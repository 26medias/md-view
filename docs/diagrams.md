# Diagrams in Markdown

Write a diagram inside a fenced code block. The label after the opening backticks tells md-view which renderer to use. Both renderers work offline.

## Mermaid

Try this flowchart in a new Markdown file.

````markdown
```mermaid
flowchart LR
  A[Draft] --> B{Review}
  B -->|Revise| A
  B -->|Approve| C[Publish]
```
````

```mermaid
flowchart LR
  A[Draft] --> B{Review}
  B -->|Revise| A
  B -->|Approve| C[Publish]
```

## Graphviz

Use `dot` or `graphviz` for a graph written in the DOT language.

````markdown
```dot
digraph dependencies {
  rankdir=LR
  node [shape=box, style=rounded]
  Reader -> Markdown
  Reader -> Diagrams
  Diagrams -> Mermaid
  Diagrams -> Graphviz
}
```
````

```dot
digraph dependencies {
  rankdir=LR
  node [shape=box, style=rounded]
  Reader -> Markdown
  Reader -> Diagrams
  Diagrams -> Mermaid
  Diagrams -> Graphviz
}
```

## Reading large diagrams

Click a diagram to enlarge it. Click again or press **Escape** to return to the page.

## Troubleshooting

- **Only code appears.** Check the fence label. Use lowercase `mermaid`, `dot` or `graphviz`.
- **A warning appears above the source.** Hover over the warning for the renderer’s error. Fix the source in your editor, save it and press **Ctrl+R** in md-view.
- **An edit is missing.** Check the full path by hovering over the tab. Two files can share a name.

[Back to md-view](../README.md)
