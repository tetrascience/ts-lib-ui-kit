/**
 * Demo panels for the AssistantLayout stories, shared with the app-shell story
 * that hosts the same view. Not exported from the package.
 */

// The header cap comes from AssistantLayout (`assistantTitle`); the slot is
// just the message body + composer. The composer sits in a muted tray so it
// reads as a distinct compose zone.
export function MockAssistant() {
  return (
    <>
      <div className="flex-1 space-y-3 overflow-auto p-3 text-sm">
        <div className="ml-auto w-fit max-w-[80%] rounded-lg bg-primary px-3 py-2 text-primary-foreground">
          Which leads have the best developability?
        </div>
        <div className="w-fit max-w-[85%] rounded-lg bg-muted px-3 py-2">
          Leads 3, 7 and 12 score highest on aggregation and thermostability. Want me to filter the table to those?
        </div>
      </div>
      <div data-testid="composer" className="shrink-0 border-t border-border bg-muted/40 p-3">
        <div className="flex h-9 items-center rounded-lg border border-input bg-card px-3 text-sm text-muted-foreground">
          Ask anything…
        </div>
      </div>
    </>
  );
}

export function MockContent() {
  return (
    <div className="flex-1 overflow-auto p-5">
      <h2 className="text-lg font-semibold">Antibody Lead Selection</h2>
      <p className="mt-1 text-sm text-muted-foreground">
        Main content area. Use the dock controls in the top bar to move the AI Assistant left, bottom, or right — or
        click the active icon again to hide it and reclaim the full width.
      </p>
      <div className="mt-4 grid grid-cols-3 gap-3">
        {Array.from({ length: 9 }).map((_, i) => (
          <div key={i} className="rounded-lg border border-border bg-background p-4 text-sm">
            Lead {i + 1}
          </div>
        ))}
      </div>
    </div>
  );
}
