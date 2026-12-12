# Document pipeline

Both diagrams render locally. Follow the [reading notes](notes%20and%20links.md) to check relative paths.

## Mermaid

```mermaid
flowchart LR
  A[Markdown] --> B{Fence}
  B -->|mermaid| C[Mermaid]
  B -->|dot| D[Graphviz]
  C --> E[Diagram]
  D --> E
```

## Graphviz

```dot
digraph workspace {
  rankdir=LR
  node [shape=box style="rounded,filled" fillcolor="#edf6f2" color="#458476" fontname="sans-serif"]
  Reader -> Tabs
  Reader -> Splits
  Tabs -> Session
  Splits -> Session
}
```
