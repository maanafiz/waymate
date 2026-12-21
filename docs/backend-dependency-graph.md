# Backend dependency graph

Generated from the real imports by `npm run arch:graph` (in `backend/`). Do not edit by hand.
An arrow means "imports". The rules behind it are checked by `npm run arch`.

```mermaid
flowchart LR

subgraph 0["src"]
1["app.ts"]
2["core"]
3["createApp.ts"]
4["deps.ts"]
5["docs"]
6["index.ts"]
subgraph 7["modules"]
8["agent"]
9["health"]
A["places"]
B["routing"]
C["trips"]
end
subgraph D["providers"]
E["google"]
F["index.ts"]
G["llmProvider.ts"]
H["placeProvider.ts"]
I["routeProvider.ts"]
end
J["shared"]
end
1-->2
1-->3
1-->4
2-->J
3-->2
3-->5
3-->9
3-->A
3-->B
3-->C
3-->F
4-->2
4-->3
4-->F
5-->A
5-->B
5-->C
6-->2
6-->3
6-->4
A-->J
A-->2
A-->H
B-->J
B-->2
B-->I
C-->J
C-->2
C-->I
E-->2
E-->J
E-->H
E-->I
F-->2
F-->E
F-->H
F-->I
H-->J
I-->J
```
