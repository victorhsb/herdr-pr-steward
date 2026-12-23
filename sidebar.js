// Keep the rest of the user's layout, including any custom pane dimensions.
export function addSidebar(layout) {
  const id = "my-open-prs";
  const sidebar = layout.children?.find(node => node.id === "sidebar");
  const lists = sidebar?.children?.find(node => node.id === "sidebar-lists");
  const agents = lists?.children?.findIndex(node => node.id === "agents");
  if (lists?.type !== "column" || agents == null || agents < 0) {
    throw new Error("Expected the Spaces and Agents sidebar from Herdr's main layout.");
  }

  const existing = lists.children.find(node => node.id === id);
  if (existing?.content?.mod === id && layout.options?.pull_requests) return false;
  const hasId = node => node.id === id || node.children?.some(hasId);
  if (hasId(layout) || layout.options?.pull_requests) {
    throw new Error("The layout already uses my-open-prs or pull_requests. Check it before installing.");
  }

  lists.children.splice(agents + 1, 0, {
    id, type: "block", content: { mod: id, props: { sidebar: true } },
    size: { weight: 1 }, min: 72
  });
  layout.options ??= {};
  layout.options.pull_requests = {
    kind: "switch",
    label: "Pull requests",
    description: "Show your open GitHub pull requests below Agents.",
    default: true,
    set: { off: { [id]: { hidden: true } } }
  };
  return true;
}
