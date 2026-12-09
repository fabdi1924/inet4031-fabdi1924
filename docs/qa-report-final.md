# QA Report — Final (drafted before implementation)

Status legend: [ ] not run   [x] pass   [F] fail
Fill results as each criterion is executed. Do not pre-check boxes.

## C1 — web autoscales under >=3x baseline
- [x] Baseline recorded: B = 2.86 req/s (evidence/baseline-k6.txt)
- [x] Stepped k6 reaches >= 3B (8.71 req/s average; evidence/scaleout-k6.txt)
- [x] kubectl get hpa shows replicas 1 -> >=2 (evidence/hpa-over-time.txt 1-->2-->3)
- [x] http_req_failed < 0.01 during scale-out (0.00% evidence/scaleout-k6.txt)
- [x] maxReplicas = 4 in HPA manifest (MAXPODS 4 in hpa-over-time.txt)

## C2 — pod delete + rollout under load, <1% fail for 3m
- [x] k6 steady 3m, 10 VUs, web Service target only
- [x] one web pod deleted mid-run; timestamp recorded (evidence/drill-timeline.txt)
- [x] new image tag shipped via PR -> Deploy gate -> deploy.sh; start/end recorded
- [x] http_req_failed < 0.01 whole run (evidence/drill-k6.txt)

## C3 — PDB
- [x] week-5/web-pdb.yaml minAvailable 1, selector app=web
- [x] evidence/pdb-at-start.txt (replicas 1: Current 1, Allowed disruptions 0) captured
- [x] evidence/pdb-when-scaled.txt (replicas 3: Current 3, Allowed disruptions 2) captured
- [x] evidence/pdb-explanation.md covers voluntary vs involuntary + one-node caveat

## C4 — network trace + db-clients
- [x] ARCHITECTURE.md traces k6 -> web svc -> web pod -> db svc -> db pod
- [x] names every Service, DNS name, endpoint, netpol (db-clients)
- [x] ALLOWED: app=web -> db:5432 (policy pre-existing, 30d; unrestricted before not reproducible)
- [x] AFTER: app=web -> db:5432 ALLOWED
- [x] AFTER: app=other -> db:5432 DENIED
- [x] evidence/netpol-test.txt holds allowed + denied with headers

## C5 — memory budget
- [x] evidence/memory-budget.md arithmetic proves added limits <= 768Mi
- [x] maxReplicas capped (4) in HPA manifest
- [x] free -h and kubectl top pods -A captured

## Known limits (Local VM)
- single node: PDB guards voluntary eviction only; a node failure takes everything down
- ~846Mi RAM free; web mem limit kept <=128Mi so 4 replicas fit the 768Mi budget
