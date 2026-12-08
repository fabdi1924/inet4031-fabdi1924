# QA Report — Final (drafted before implementation)

Status legend: [ ] not run   [x] pass   [F] fail
Fill results as each criterion is executed. Do not pre-check boxes.

## C1 — web autoscales under >=3x baseline
- [x] Baseline recorded: B = __2.86_ req/s (evidence/baseline-k6.txt)
- [ ] Stepped k6 reaches >= 3B
- [ ] kubectl get hpa shows replicas 1 -> >=2 (evidence/hpa-over-time.txt)
- [ ] http_req_failed < 0.01 during scale-out (evidence/scaleout-k6.txt)
- [ ] maxReplicas = 4 in HPA manifest

## C2 — pod delete + rollout under load, <1% fail for 3m
- [ ] k6 steady 3m, 10 VUs, web Service target only
- [ ] one web pod deleted mid-run; timestamp recorded (evidence/drill-timeline.txt)
- [ ] new image tag shipped via PR -> Deploy gate -> deploy.sh; start/end recorded
- [ ] http_req_failed < 0.01 whole run (evidence/drill-k6.txt)

## C3 — PDB
- [ ] week-5/web-pdb.yaml minAvailable 1, selector app=web
- [ ] evidence/pdb-at-start.txt (replicas 1) captured
- [ ] evidence/pdb-when-scaled.txt (replicas 3) captured
- [ ] evidence/pdb-explanation.md covers voluntary vs involuntary + one-node caveat

## C4 — network trace + db-clients
- [ ] ARCHITECTURE.md traces k6 -> web svc -> web pod -> db svc -> db pod
- [ ] names every Service, DNS name, endpoint, netpol (db-clients)
- [ ] BEFORE: web -> db ALLOWED
- [ ] AFTER: web -> db ALLOWED
- [ ] AFTER: db (non-web) -> db DENIED
- [ ] evidence/netpol-test.txt holds all three

## C5 — memory budget
- [ ] evidence/memory-budget.md arithmetic proves added limits <= 768Mi
- [ ] maxReplicas capped (4) in HPA manifest
- [ ] free -h and kubectl top pods -A captured

## Known limits (Local VM)
- single node: PDB guards voluntary eviction only; a node failure takes everything down
- ~846Mi RAM free; web mem limit kept <=128Mi so 4 replicas fit the 768Mi budget
