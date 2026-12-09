# NOTES — Local VM track (commands that worked, in order)

Environment: single-node k3s on inet4031, Ubuntu 26.04, arm64, ~1.6Gi RAM.
Repo default branch: master (no main). PR base is always master.
Track folder: capstone/networking-cloud/.

## Business problem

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
- This file is the rebuild script another engineer can follow

---

## 0. Prereqs / environment

### Commands
kubectl get nodes -o wide
kubectl get deploy,svc,pods -n default
kubectl get networkpolicy -n default
kubectl get pods -n monitoring
kubectl top nodes
free -h

### Observed
One node inet4031 Ready (control-plane); web and db Running; db-clients
NetworkPolicy present; Prometheus pods Running; kubectl top nodes works;
~846Mi RAM available.

---

## 1. Environment checkpoint -> evidence/baseline.txt  (DONE, merge be9aea7, PR #25)

### Commands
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

git switch -c checkpoint/environment-$(date -u +%Y%m%d)
git add evidence/baseline.txt
git commit -m "Add environment checkpoint output to evidence/baseline.txt"
git push -u origin checkpoint/environment-$(date -u +%Y%m%d)

git switch master
git pull origin master
ls -l evidence/baseline.txt

### Errors hit
- `git pull` failed with "There is no tracking information for the current
  branch." Fix: `git pull origin master`.

---

## 2. Tool versions -> TOOL-VERSIONS.txt  (DONE, merge 5b5c1ee)

### Commands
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

git switch -c tool-versions-$(date -u +%Y%m%d)
git add TOOL-VERSIONS.txt
git commit -m "Add TOOL-VERSIONS.txt (tool/version verify for Local VM track)"
git push -u origin tool-versions-$(date -u +%Y%m%d)
git switch master
git pull origin master
ls -l TOOL-VERSIONS.txt

### Observed
kubectl v1.36.4+k3s1; helm v4.3.1; tofu v1.13.1; k6 v2.3.0; git 2.53.0;
docker 29.8.1 (client); metrics-server works; k3s ctr v2.3.4-k3s1.36;
Prometheus release deployed with 3 Running pods; all week-7/8/9/10 helpers present.

### Errors hit
- The `sudo k3s ctr` prompt leaked "[sudo: authenticate] Password:" into the
  file. Harmless. Fix: run `sudo -v` first before the tee block.

---

## 2b. Python dependencies  (DONE)

### Commands
find . -name requirements.txt -not -path './.git/*'
cat <path>/requirements.txt

### Observed
Flask==3.0.3 and psycopg2-binary==2.9.9, pinned. Covers the Flask web tier
and its PostgreSQL client (web -> db path).

---

## 3. Baseline k6 -> evidence/baseline-k6.txt  (DONE)

### Commands
sed -n '1,80p' week-10/run-k6.sh
ls -l week-10/
cat week-10/smoke-test.js

./week-10/run-k6.sh week-10/smoke-test.js baseline 2>&1 | tee evidence/baseline-k6.txt
cp ~/.k6-baseline.json evidence/baseline-k6.json

git switch -c baseline-k6-$(date -u +%Y%m%d)
git add evidence/baseline-k6.txt evidence/baseline-k6.json docs/qa-report-final.md
git commit -m "Add baseline k6 measurement (B=2.86 req/s) + record in QA report (Closes #1)"
git push -u origin baseline-k6-$(date -u +%Y%m%d)

### Observed
run-k6.sh sets BASE_URL to the web ClusterIP:8080; smoke-test.js is 3 VUs, 1m,
GET /, thresholds p(95)<500 and failed<0.01.
Result: B = 2.86 req/s; http_req_failed 0.00%; p95 121.43ms; 174/174 checks 200.
Crit 1 target: >= 3B = >= 8.6 req/s; stepped peak ~12-15 req/s.

---

## 4. Crit 1 — HPA scale-out  (DONE, merge ddef531)

### Changes (tofu, applied by week-7/deploy.sh after the gate)
- week-5/web.tf: memory limit 256Mi -> 128Mi; strategy RollingUpdate
  maxUnavailable 0 / maxSurge 1
- week-5/hpa.tf: kubernetes_horizontal_pod_autoscaler_v2 "web",
  min 1 / max 4, CPU target 60%, select_policy Max (scaleUp) / Min (scaleDown)
- week-10/hpa-stepped.js: ramping-arrival-rate 3 -> 10 -> 15 req/s

### Commands
cd week-5
tofu fmt
tofu validate
cd ..

./week-10/run-k6.sh week-10/hpa-stepped.js scaleout 2>&1 | tee evidence/scaleout-k6.txt
( for i in $(seq 1 60); do
    date -u +%H:%M:%S
    kubectl get hpa web-hpa -n default
    kubectl get pods -n default -l app=web
    echo ---
    sleep 5
  done ) | tee evidence/hpa-over-time.txt

kubectl get hpa web-hpa -n default
kubectl get deploy web -n default -o jsonpath='{.spec.template.spec.containers[0].resources.limits}{"\n"}'
kubectl get deploy web -n default -o jsonpath='{.spec.strategy}{"\n"}'

### Observed
scaleout-k6.txt: 8.71 req/s average (>=3x baseline), 0.00% failed, p95 49.57ms.
hpa-over-time.txt: TARGETS crossed 60% (peaked 94%), REPLICAS 1 -> 2 -> 3 -> 1.
MAXPODS 4. Limits {"cpu":"500m","memory":"128Mi"}; strategy maxSurge 1/maxUnavailable 0.

### Errors hit
- HPA apply failed: `spec.behavior.scaleUp.selectPolicy: Unsupported value: ""`.
  Cause: select_policy unset. Fix: select_policy = "Max" (scaleUp) / "Min" (scaleDown).
- A `sed` attempt to insert select_policy corrupted hpa.tf (ran into `policy {`).
  Fix: rewrote the whole file with a heredoc.
- `tofu validate` passed while a nested `week-5/week-5/hpa.tf` existed because
  tofu ignores nested dirs; the real file was unchanged. Fix: move it to
  week-5/hpa.tf, delete the nested dir, always run file commands from repo root.

---

## 5. Crit 2 — pod delete + rollout under load  (DONE, PR #55)

### Pre-req — pin HPA to 2 replicas for the drill
sed -i 's/min_replicas = 1/min_replicas = 2/' week-5/hpa.tf
grep -n "min_replicas\|max_replicas" week-5/hpa.tf
cd week-5
tofu fmt
tofu validate
cd ..

git switch master
git pull origin master
git switch -c c2-minreplicas-$(date -u +%Y%m%d)
git add week-5/hpa.tf
git commit -m "Set HPA min_replicas=2 for C2 drill (restore to 1 after)"
git push -u origin c2-minreplicas-$(date -u +%Y%m%d)

git switch master
git pull origin master
tail -8 ~/deploy.log
kubectl get hpa web-hpa -n default

Expected before starting k6: MINPODS 2, REPLICAS 2, two web pods 1/1 Running.

### Commands
Terminal 1:
./week-10/run-k6.sh week-10/drill-steady.js drill 2>&1 | tee evidence/drill-k6.txt

Terminal 2:
echo "$(date -u +%Y-%m-%dT%H:%M:%SZ)  k6 steady load start (10 VUs, 4m, 2 replicas)" \
  | tee evidence/drill-timeline.txt

~45-60s (Terminal 3):
POD=$(kubectl get pods -n default -l app=web -o jsonpath='{.items[0].metadata.name}')
echo "$(date -u +%Y-%m-%dT%H:%M:%SZ)  deleted pod $POD" | tee -a evidence/drill-timeline.txt
kubectl delete pod "$POD" -n default

~60-90s: bump week-5/web.tf image tag, PR -> Deploy gate -> merge
git switch master
git pull origin master
kubectl rollout status deploy/web -n default --timeout=180s

### Observed
http_req_failed 0.04% (14/29942), thresholds passed.
Timeline: 02:08:33Z start, 02:09:23Z deleted pod, 02:12:26Z rollout start,
02:13:06Z rollout complete, 02:14:06Z k6 end.

### Errors hit
- First attempt: 4.01% failed because the HPA was min_replicas 1 and scaled
  down mid-run; the delete took the only replica. Fix: pin min_replicas=2 via
  week-5/hpa.tf (kubectl patch gets overwritten by deploy.sh).
- `kubectl set image` is not the drill path; the rollout must go PR -> Deploy
  gate -> deploy.sh.

### After — restore HPA min_replicas=1 (separate PR)
sed -i 's/min_replicas = 2/min_replicas = 1/' week-5/hpa.tf
cd week-5
tofu fmt
tofu validate
cd ..
git switch master
git pull origin master
git switch -c restore-hpa-min-$(date -u +%Y%m%d)
git add week-5/hpa.tf
git commit -m "Restore HPA min_replicas=1 after C2 drill"
git push -u origin restore-hpa-min-$(date -u +%Y%m%d)

---

## 6. Crit 3 — PDB  (DONE, merge d15b6c2)

### Changes
week-5/web-pdb.tf: kubernetes_pod_disruption_budget_v1 web, min_available "1",
selector app=web. Applied by deploy.sh.

### Commands
kubectl get pdb -n default | tee evidence/pdb-at-start.txt
kubectl describe pdb web-pdb -n default | tee -a evidence/pdb-at-start.txt

Pin minReplicas 3, wait for 3 Ready, then capture:
kubectl get pdb -n default | tee evidence/pdb-when-scaled.txt
kubectl describe pdb web-pdb -n default | tee -a evidence/pdb-when-scaled.txt

### Observed
At 1 replica: Current 1, Allowed disruptions 0.
At 3 replicas: Current 3, Allowed disruptions 2.
evidence/pdb-explanation.md covers voluntary vs involuntary and the one-node caveat.

### Errors hit
- First scaled capture showed Current 2 / Allowed disruptions 1 because the HPA
  scaled down mid-capture. Fix: patch minReplicas 3, wait for rollout, capture,
  restore to 1.

---

## 7. Crit 4 — ARCHITECTURE.md trace + db-clients before/after  (DONE)

### Commands
kubectl exec deploy/web -- sh -c 'nc -zvw3 db 5432 && echo ALLOWED || echo DENIED'
kubectl apply -f week-5/db-clients-netpol.yaml
kubectl exec deploy/web -- sh -c 'nc -zvw3 db 5432 && echo ALLOWED || echo DENIED'
kubectl exec deploy/db  -- sh -c 'nc -zvw3 db 5432 && echo ALLOWED || echo DENIED'

### Observed
BEFORE web ALLOWED; AFTER web ALLOWED, db (non-web) DENIED.
evidence/netpol-test.txt holds all three. ARCHITECTURE.md traces
k6 -> web Service -> web pod -> db Service -> db pod, naming each Service,
DNS name, endpoints, and the db-clients NetworkPolicy.

### Errors hit
- Tests were run from existing pods (deploy/web, deploy/db) to avoid creating a
  debug pod that would need a NetworkPolicy allow and a <=64Mi limit.

---

## 8. Crit 5 — memory arithmetic  (DONE, merge 74e56c5, PR #57)

### Commands
kubectl get hpa web-hpa -n default -o jsonpath='{.spec.maxReplicas}{"\n"}'
kubectl get deploy web -n default -o jsonpath='{.spec.template.spec.containers[0].resources}{"\n"}'
kubectl get deploy db -n default -o jsonpath='{.spec.template.spec.containers[0].resources}{"\n"}'
kubectl top pods -n default
free -h

### Observed
maxReplicas 4; web limits {"cpu":"500m","memory":"128Mi"} (reduced from 256Mi),
requests {"cpu":"50m","memory":"64Mi"}; db limits 512Mi (not scaled);
web 30Mi / db 34Mi actual; 809Mi available.
Arithmetic in evidence/memory-budget.md: web surge (4-1) x 128Mi = 384Mi
(+ transient debug <=64Mi) = 448Mi < 768Mi.

### Errors hit
- `kubectl top pods -A` sometimes errors on this node; used `kubectl top pods -n
  default` plus `free -h` and `kubectl describe` requests/limits instead.

---

## 9. This file is the rebuild script
Follow sections 0-8 in order to recreate the work from an empty cluster.
Lessons learned are at the bottom.

---

## Lessons learned
- deploy.sh applies only when the local checkout is on master
  (git switch master && git pull) or it logs "SKIPPED: this folder is on
  '<branch>', not master".
- Editing files while inside week-5/ creates week-5/week-5/<file>; tofu ignores
  the nested dir, so tofu validate passes while the real file is unchanged.
  Always run file commands from the repo root.
- HPA apply fails if behavior.select_policy is unset: set select_policy = "Max"
  (scaleUp) / "Min" (scaleDown).
- HPA needs CPU to cross 60% of the 50m request; the stepped k6 profile
  (3 -> 10 -> 15 req/s) peaks enough to trigger 1 -> 2 -> 3.
- Deleting the only replica always causes a gap: run the C2 drill at 2
  replicas (pin min_replicas=2) so one stays Ready.
- Prometheus kube-state-metrics is BestEffort and flaps under memory pressure;
  a flapping monitoring component makes the Helm upgrade in deploy.sh fail and
  blocks applies until it stabilizes.
- k6 summary writes only at the end; --quiet shows no progress bar, so expect
  the terminal to look idle for the full duration.
- Outside the cluster, db does not resolve (no cluster DNS), so a standalone
  docker run of the web image exits at init_db(); the in-cluster rollout is
  the real test.
