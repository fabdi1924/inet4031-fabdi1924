# Memory budget — added/scaled beyond baseline

Budget: added or scaled memory limits must stay under 768Mi beyond today's
baseline. maxReplicas capped at 4 (Flask-tier cap); db not scaled.

## Baseline (not counted as "added")
- web:      1 replica x 128Mi limit (limit was reduced 256Mi -> 128Mi in C1)
- db:       1 replica x 512Mi limit (not scaled)
- db-exporter: existing, not scaled
- Prometheus (monitoring): existing Helm release, not scaled by this work

## Added / scaled beyond baseline
- web surge: maxReplicas 4 - baseline 1 = 3 extra replicas x 128Mi = 384Mi
- debug pods: transient DNS-check pod, limit 64Mi, deleted after use (worst case 64Mi)
- db: NOT scaled (rule: do not scale the database) = 0Mi
- HPA/PDB: control objects, no container memory limits

Total added limit = 384Mi + 64Mi = 448Mi
448Mi < 768Mi  ->  under budget.

## Live checks
- kubectl get hpa web-hpa -n default -> maxReplicas 4
- kubectl get deploy web ... resources -> limits {"cpu":"500m","memory":"128Mi"},
  requests {"cpu":"50m","memory":"64Mi"}
- kubectl top pods -n default -> web 30Mi, db 34Mi (actual usage well under limits)
- free -h -> Mem 1.6Gi total, 809Mi available (node headroom observed)

## Note
The web limit was reduced from 256Mi to 128Mi so that 4 replicas fit:
(4 - 1) x 128Mi = 384Mi surge, leaving headroom for a transient debug pod
(<=64Mi) under the 768Mi cap.
