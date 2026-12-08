# NOTES — Local VM track (commands that worked, in order)

Environment: single-node k3s on inet4031, Ubuntu 26.04, arm64, ~1.6Gi RAM.
Repo default branch: master (no main). PR base is always master.
Track folder: capstone/networking-cloud/.

## Business problem (in my words)

Sam Whitfield (Platform Team lead) is asking on behalf of Marcus Reyes (CTO)
and Dana Okafor (Director of Operations). Harborlight just won a depot
contract and statustracker traffic will roughly triple; today web and db each
run one replica, so a dead web pod means the Support Desk sees errors until
Kubernetes reschedules it, and nothing adds capacity when load rises. "Done"
means the platform scales on its own under tripled load and keeps serving
through a pod failure — proven with measurements, on the existing single VM,
no new paid services, under the 768Mi memory budget, before the QBR.

## What I'm building (Local VM mapping of the criteria)
- web autoscales on CPU (HPA, maxReplicas 4) so tripled load is absorbed
- pod delete + rolling image rollout under k6 load stays under 1% failed requests
- PDB on web, with an honest note that on one node it only guards voluntary eviction
- ARCHITECTURE.md trace k6 -> web svc -> web pod -> db svc -> db pod, incl. db-clients
- memory-budget.md proving everything added stays under 768Mi, maxReplicas capped
- RUNBOOK.md another engineer can follow

---

## 0. Prereqs / environment (inspected during checkpoint)

kubectl get nodes -o wide
kubectl get deploy,svc,pods -n default
kubectl get networkpolicy -n default
kubectl get pods -n monitoring
kubectl top nodes
free -h

Observed: one node inet4031 Ready (control-plane); web and db Running;
db-clients NetworkPolicy present; Prometheus pods Running; kubectl top nodes works;
~846Mi RAM available.

---

## 1. Environment checkpoint -> evidence/baseline.txt  (DONE, merge be9aea7, PR #25)

Captured all seven checkpoint commands in one tee block:

{
  echo "### Environment Checkpoint — $(date -u +%Y-%m-%dT%H:%M:%SZ) on $(hostname)"
  echo
  echo "## kubectl get nodes -o wide"
  kubectl get nodes -o wide
  echo
  echo "## kubectl get deploy,svc,pods -n default"
  kubectl get deploy,svc,pods -n default
  echo
  echo "## kubectl get networkpolicy -n default"
  kubectl get networkpolicy -n default
  echo
  echo "## kubectl get pods -n monitoring"
  kubectl get pods -n monitoring
  echo
  echo "## health check http_code"
  curl -s -o /dev/null -w "%{http_code}\n" \
    http://$(kubectl get service web -o jsonpath='{.spec.clusterIP}'):8080/health
  echo
  echo "## kubectl top nodes"
  kubectl top nodes
  echo
  echo "## tail -5 ~/deploy.log"
  tail -5 ~/deploy.log
} 2>&1 | tee evidence/baseline.txt

Branch, commit, push:

git switch -c checkpoint/environment-$(date -u +%Y%m%d)
git add evidence/baseline.txt
git status
git commit -m "Add environment checkpoint output to evidence/baseline.txt"
git push -u origin checkpoint/environment-$(date -u +%Y%m%d)

PR #25 base master -> merged as be9aea7. Verified on master:

git switch master
git pull origin master
ls -l evidence/baseline.txt

First attempt failed with "There is no tracking information for the current branch"
because local master had no upstream. Fix:

git pull origin master

---

## 2. Tool versions -> TOOL-VERSIONS.txt  (DONE, merge 5b5c1ee)

One tee block captured each tool the Local VM table names:

{
  echo "### TOOL-VERSIONS — $(date -u +%Y-%m-%dT%H:%M:%SZ) on $(hostname)"
  echo
  echo "## kubectl"
  kubectl version --client 2>&1
  echo "KUBECONFIG=${KUBECONFIG:-<unset>}"
  kubectl config current-context 2>&1
  kubectl get nodes -o wide 2>&1
  echo
  echo "## helm"
  helm version 2>&1
  echo
  echo "## tofu"
  tofu version 2>&1
  echo
  echo "## k6"
  k6 version 2>&1
  echo
  echo "## git"
  git --version 2>&1
  echo
  echo "## docker"
  docker version --format '{{.Client.Version}} (client)' 2>&1
  echo
  echo "## metrics-server (kubectl top)"
  kubectl top nodes 2>&1
  echo
  echo "## memory (free -h)"
  free -h 2>&1
  echo
  echo "## k3s ctr (image import tool)"
  sudo k3s ctr version 2>&1 | head -5
  echo
  echo "## Prometheus release (monitoring)"
  helm list -n monitoring 2>&1
  kubectl get pods -n monitoring 2>&1
  echo
  echo "## helper files the table names"
  ls -l week-7/deploy.sh 2>&1
  ls -l week-8/ruleset.json 2>&1
  ls -l .github/workflows/deploy-gate.yml 2>&1
  ls -l week-9/backup.sh week-9/restore.sh 2>&1
  ls -l week-10/sql.sh week-10/run-k6.sh 2>&1
} 2>&1 | tee TOOL-VERSIONS.txt

Observed versions: kubectl v1.36.4+k3s1; helm v4.3.1; tofu v1.13.1; k6 v2.3.0;
git 2.53.0; docker 29.8.1 (client); metrics-server works; k3s ctr v2.3.4-k3s1.36;
Prometheus release deployed with 3 Running pods; all week-7/8/9/10 helpers present.

Branch, commit, push, merge (PR base master -> 5b5c1ee):

git switch -c tool-versions-$(date -u +%Y%m%d)
git add TOOL-VERSIONS.txt
git status
git commit -m "Add TOOL-VERSIONS.txt (tool/version verify for Local VM track)"
git push -u origin tool-versions-$(date -u +%Y%m%d)
git switch master && git pull origin master && ls -l TOOL-VERSIONS.txt

The sudo k3s ctr prompt leaked "[sudo: authenticate] Password:" into the file.
Harmless; next time run sudo -v first.

---

## 2b. Python dependencies (DONE)

requirements.txt (in the repo) contains:
  Flask==3.0.3
  psycopg2-binary==2.9.9

Pinned; covers the Flask web tier and its PostgreSQL client (web -> db path).

---

## 3. Baseline k6 -> evidence/baseline-k6.txt (DONE)

Inspected the helper first:

sed -n '1,80p' week-10/run-k6.sh
ls -l week-10/
cat week-10/smoke-test.js

run-k6.sh sets BASE_URL=http://<web ClusterIP>:8080 itself and writes
$HOME/.k6-<label>.json; smoke-test.js is 3 VUs, 1m, GET ${BASE_URL}/,
thresholds p(95)<500 and failed<0.01.

Ran it:

./week-10/run-k6.sh week-10/smoke-test.js baseline 2>&1 | tee evidence/baseline-k6.txt
cp ~/.k6-baseline.json evidence/baseline-k6.json

Result (real):

baseline: p50 32 ms | p95 121 ms | 2.9 requests/s | 0.0% failed | 4 KB per response
Thresholds: all passed.

Metrics: http_reqs 174 over 60s -> B = 2.86 req/s; http_req_failed 0.00%;
p95 121.43ms; 174/174 checks status is 200.

=> Crit 1 target: >= 3B = >= 8.6 req/s; stepped peak ~12-15 req/s (4-5x baseline).

Updated docs/qa-report-final.md C1 first box to [x] with B, then committed:

git switch -c baseline-k6-$(date -u +%Y%m%d)
git add evidence/baseline-k6.txt evidence/baseline-k6.json docs/qa-report-final.md
git status
git commit -m "Add baseline k6 measurement (B=2.86 req/s) + record in QA report (Closes #1)"
git push -u origin baseline-k6-$(date -u +%Y%m%d)

---

## 
## 4. Crit 1 — HPA scale-out (DONE, merge ddef531)

Changes (tofu, applied by week-7/deploy.sh after the gate):
- week-5/web.tf: memory limit 256Mi -> 128Mi; added strategy RollingUpdate
  maxUnavailable 0 / maxSurge 1
- week-5/hpa.tf: new kubernetes_horizontal_pod_autoscaler_v2 "web"
  min 1 / max 4, CPU target 60%, scaleUp stabilization 0s,
  select_policy Max (scaleUp) / Min (scaleDown)
- week-10/hpa-stepped.js: ramping-arrival-rate 3 -> 10 -> 15 req/s

errors along the way: the HPA apply failed with
  spec.behavior.scaleUp.selectPolicy: Unsupported value: ""
because select_policy was unset. Fix: select_policy = "Max" / "Min".
(A sed attempt corrupted hpa.tf; rewrote the file with a heredoc.)

Evidence (two terminals started together):
./week-10/run-k6.sh week-10/hpa-stepped.js scaleout 2>&1 | tee evidence/scaleout-k6.txt
( for i in $(seq 1 60); do
    date -u +%H:%M:%S
    kubectl get hpa web-hpa -n default
    kubectl get pods -n default -l app=web
    echo ---
    sleep 5
  done ) | tee evidence/hpa-over-time.txt

Result:
- scaleout-k6.txt: 8.71 req/s average (>=3x baseline 2.86), 0.00% failed,
  p95 49.57ms, thresholds passed
- hpa-over-time.txt: TARGETS crossed 60% (peaked 94%), REPLICAS 1 -> 2 (line 132)
  -> 3 (line 260) -> back to 1. MAXPODS 4.

Confirmed after deploy.sh:
kubectl get hpa web-hpa -n default
kubectl get deploy web -n default -o jsonpath='{.spec.template.spec.containers[0].resources.limits}{"\n"}'
kubectl get deploy web -n default -o jsonpath='{.spec.strategy}{"\n"}'


---

## 5. Crit 2 — pod delete + rollout under load (TODO)

# steady k6 10 VUs 3m against web Service
# kubectl delete pod one web pod mid-run; record timestamp
# PR bumps image tag -> Deploy gate -> deploy.sh; record rollout start/end
# save: evidence/drill-k6.txt, evidence/drill-timeline.txt, evidence/rollout-status.txt

---

## 6. Crit 3 — PDB (TODO)

# week-5/web-pdb.yaml: minAvailable 1, selector app=web
kubectl get pdb -n default > evidence/pdb-at-start.txt
kubectl describe pdb web-pdb -n default >> evidence/pdb-at-start.txt
kubectl scale deploy/web --replicas=3
kubectl get pdb -n default > evidence/pdb-when-scaled.txt
kubectl describe pdb web-pdb -n default >> evidence/pdb-when-scaled.txt

---

## 7. Crit 4 — ARCHITECTURE.md trace + db-clients before/after (TODO)

# trace k6 -> web svc -> web pod -> db svc -> db pod; name svc/DNS/endpoint/netpol
# tests from EXISTING pods (no new debug pod):
kubectl exec deploy/web -- sh -c 'nc -zvw3 db 5432 && echo ALLOWED || echo DENIED'
kubectl apply -f week-5/db-clients-netpol.yaml
kubectl exec deploy/web -- sh -c 'nc -zvw3 db 5432 && echo ALLOWED || echo DENIED'
kubectl exec deploy/db  -- sh -c 'nc -zvw3 db 5432 && echo ALLOWED || echo DENIED'

---

## 8. Crit 5 — memory arithmetic (TODO)

# evidence/memory-budget.md: prove added limits <= 768Mi
# web surge 3 x 128Mi = 384Mi (+ debug <=64Mi) = <=448Mi < 768Mi
# maxReplicas: 4 in web-hpa.yaml
free -h
kubectl top pods -A

---

## 9. RUNBOOK.md (TODO)

Condense sections 1-8 into numbered rebuild steps + rollback:

kubectl rollout undo deploy/web -n default
kubectl delete hpa web-hpa -n default
kubectl delete pdb web-pdb -n default
