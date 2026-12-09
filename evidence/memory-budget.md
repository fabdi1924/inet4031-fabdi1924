# Memory budget

## maxReplicas
4

## web resources
{"limits":{"cpu":"500m","memory":"128Mi"},"requests":{"cpu":"50m","memory":"64Mi"}}

## db resources
{"limits":{"cpu":"500m","memory":"512Mi"},"requests":{"cpu":"100m","memory":"128Mi"}}

## actual usage
NAME                           CPU(cores)   MEMORY(bytes)   
db-549b76cf5-ngzzd             3m           27Mi            
db-exporter-79c48f9f55-69l2m   1m           7Mi             
web-6944db545c-tvb7j           11m          30Mi            

## node memory
               total        used        free      shared  buff/cache   available
Mem:           5.3Gi       1.8Gi       211Mi        98Mi       3.5Gi       3.5Gi
Swap:          3.6Gi        24Ki       3.6Gi

## arithmetic
web limit 128Mi; surge (4-1) x 128Mi = 384Mi; + debug pod <=64Mi = 448Mi < 768Mi budget
db not scaled (1 replica, 512Mi limit)
