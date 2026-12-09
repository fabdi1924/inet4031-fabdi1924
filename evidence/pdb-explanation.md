# PDB explanation — web-pdb (minAvailable: 1)

## What it protects
Voluntary disruptions through the Eviction API: node drains, upgrades, maintenance.
With minAvailable 1, the PDB allows (Ready replicas - 1) simultaneous evictions:
0 at 1 replica (pdb-at-start.txt: Current 1, Allowed disruptions 0),
2 at 3 replicas (pdb-when-scaled.txt: Current 3, Allowed disruptions 2).
It blocks eviction of the last Ready pod.

## What it does NOT protect
Involuntary disruptions: node crash, OOM kill, `kubectl delete pod` (bypasses the
Eviction API), or losing the single node. On one k3s node a node failure takes
every pod down regardless of PDB.

## One-node caveat
At replicas 1 the PDB blocks a drain entirely (Allowed disruptions 0), so it must
be paired with >=2 replicas. C1 autoscaling (1 -> >=2) gives the PDB something to
protect; at 3 Ready replicas Allowed disruptions is 2.
