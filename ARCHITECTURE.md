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
