# ARCHITECTURE — statustracker request path (Local VM)

Single-node k3s. One request traced from the k6 client to the database,
naming every Service, DNS name, endpoint, and NetworkPolicy on the path.

## Path: k6 client -> web Service -> web pod -> db Service -> db pod

1. k6 client (week-10/run-k6.sh) targets the web Service by ClusterIP:
   http://<web-clusterIP>:8080/ (run-k6.sh sets BASE_URL from
   kubectl get service web -o jsonpath='{.spec.clusterIP}').

2. Service "web" (default namespace, ClusterIP, port 8080 -> targetPort 5000,
   selector app=web). kube-proxy DNATs the ClusterIP to one Ready web pod IP
   from the web endpoints (kubectl get endpoints web).

3. DNS: in-cluster consumers resolve web.default.svc.cluster.local via CoreDNS
   (Service kube-dns in kube-system). run-k6.sh resolves the ClusterIP once via
   kubectl and uses the IP directly.

4. NetworkPolicy: there is no policy selecting app=web for ingress on this
   cluster, so the web Service accepts traffic from the k6 client without a
   policy gate. (Only the db tier has an ingress policy; see step 7.)

5. The web pod receives the request on :5000 (Flask app.py). For data-bearing
   routes it opens a TCP connection to the db Service.

6. Service "db" (ClusterIP, port 5432 -> targetPort 5432, selector app=db).
   The db endpoints are a single pod IP:5432 (kubectl get endpoints db shows
   e.g. 10.42.0.216:5432).

7. DNS: web resolves db.default.svc.cluster.local via CoreDNS to the db
   ClusterIP; kube-proxy DNATs it to the db pod IP:5432.

8. NetworkPolicy "db-clients" (default namespace, policyTypes Ingress,
   podSelector app=db): allows ingress on TCP 5432 only from pods labeled
   app=web or app=db-exporter (podSelector, same namespace). All other pods
   are denied. Evidence: evidence/netpol-test.txt — app=web ALLOWED,
   a temporary app=other pod DENIED.

9. The db pod (PostgreSQL) accepts the connection; the query runs; the
   response returns on the same connection.

## Endpoints involved
- web Service: ClusterIP:8080 -> web pod IP:5000
- web endpoints: the Ready web pod IPs (1 or more, autoscaled)
- db Service: ClusterIP:5432 -> db pod IP:5432
- db endpoints: 10.42.0.216:5432 (single db pod)
- CoreDNS: kube-dns Service in kube-system (port 53)

## NetworkPolicy on the path
- db-clients: ingress to app=db:5432 from app=web / app=db-exporter only.
  The web -> db hop depends on this policy allowing app=web.

  
## Diagram — request path (k6 -> web -> db)

```mermaid
flowchart LR
  K6["k6 client<br/>week-10/run-k6.sh<br/>BASE_URL = web ClusterIP:8080"]
  subgraph NODE["k3s node inet4031 (single node)"]
    WSVC["Service web<br/>ClusterIP :8080 -> :5000<br/>selector app=web"]
    WEB["web pods (Flask :5000)<br/>HPA 1..4 replicas"]
    DNS["CoreDNS kube-dns<br/>resolves *.svc.cluster.local"]
    DSVC["Service db<br/>ClusterIP :5432<br/>selector app=db"]
    DB["db pod (PostgreSQL :5432)<br/>endpoint 10.42.0.216:5432"]
  end
  K6 -->|"HTTP GET / :8080"| WSVC
  WSVC -->|"DNAT to Ready web pod IP:5000"| WEB
  WEB -.->|"DNS: db.default.svc.cluster.local"| DNS
  WEB -->|"TCP :5432 (allowed by db-clients)"| DSVC
  DSVC -->|"DNAT to db pod IP:5432"| DB
  NP["NetworkPolicy db-clients<br/>ingress app=db:5432<br/>from app=web, app=db-exporter"]
  NP -.->|"gates web -> db"| DSVC
```

Text fallback:

```
k6 client -> Service web (ClusterIP :8080 -> :5000) -> web pod (:5000)
  -> DNS db.default.svc.cluster.local -> Service db (ClusterIP :5432)
  -> db pod (:5432)
NetworkPolicy db-clients allows app=web / app=db-exporter to app=db:5432 only.
```

## Diagram — scaling and disruption design (C1-C3)

```mermaid
flowchart TB
  HPA["HPA web-hpa<br/>min 1 / max 4, CPU 60%<br/>select_policy Max/Min"]
  PDB["PDB web-pdb<br/>minAvailable 1"]
  subgraph WEB["web Deployment (Flask)"]
    W1["web pod 1<br/>limit 128Mi"]
    W2["web pod 2<br/>limit 128Mi"]
    W3["... up to 4"]
  end
  NODE["k3s node inet4031<br/>1.6Gi RAM, 768Mi added-memory cap"]
  HPA -->|"scales 1..4 on CPU"| WEB
  PDB -.->|"guards voluntary eviction"| WEB
  WEB -->|"3 x 128Mi surge = 384Mi<br/>+ debug <=64Mi = 448Mi < 768Mi"| NODE
```

Text fallback:

```
HPA web-hpa (min 1 / max 4, CPU 60%) scales web pods.
PDB web-pdb (minAvailable 1) guards voluntary eviction of the last Ready pod.
Memory budget: web surge 3 x 128Mi = 384Mi (+ debug <=64Mi) = 448Mi < 768Mi.
```

## What I changed and why

- **web memory limit 256Mi -> 128Mi.** So 4 replicas fit the 768Mi added-memory budget: (4 - 1) x 128Mi = 384Mi surge, plus a transient debug pod (<=64Mi) = 448Mi < 768Mi. db limit stays 512Mi but db is not scaled.
- **HPA web-hpa (min 1 / max 4, CPU 60%).** Absorbs tripled load; maxReplicas capped at the Flask-tier limit of 4. `select_policy = Max` (scaleUp) / `Min` (scaleDown) is required or the Kubernetes API rejects the apply.
- **strategy RollingUpdate maxUnavailable 0 / maxSurge 1.** A rollout adds a Ready pod before removing the old one, so serving never drops to zero.
- **PDB web-pdb minAvailable 1.** Blocks voluntary eviction (drain, upgrade) of the last Ready pod. On a single node it does not protect against node failure — stated honestly; it only covers voluntary disruption.
- **db-clients.** Only `app=web` and `app=db-exporter` may reach `app=db:5432`; every other pod is denied. Verified in `evidence/netpol-test.txt`: app=web ALLOWED, a temporary app=other pod DENIED. The policy is pre-existing (30d), so the unrestricted "before" state is not reproducible live.
- **min_replicas = 2 during the C2 drill (restored to 1 after).** Deleting one of two replicas leaves one Ready, so `http_req_failed` stayed at 0.04% while a pod was deleted and a new image tag rolled out under k6 load.

