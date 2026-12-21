# Workspace interface audit · 1.9.0

The review used local browser renders of the production frontend with synthetic data. It covered dark and light themes at sizes from 720 × 460 through 1160 × 740. Executable checks separately exercised WebView2 and Windows shell behavior.

| Surface | Finding and follow-up |
| --- | --- |
| Home | Keep launch actions first. Add optional counts, adjustable section order and a compact count row at the minimum window size. |
| Quick Open | The earlier search omitted profile details and capped results at 100. Add metadata, paging, result counts, active-option semantics and a visible selection stripe. |
| Workspaces | Separate import from opening sessions. Add an accessible close label and review the expanded import instructions at minimum size. |
| Scripts | Search clipped at 820 × 620 and the editor pushed Copy below the visible area. Allow the search to grow and scale the editor to the viewport. Rechecked duplicate drafts and Copy placement. |
| Settings | Long forms scroll in compact windows. Keep the close row visible. Preserve keyboard focus indicators. |
| SSH editor | The light theme retained distinct form groups and visible Save and Connect actions at 900 × 660. |
| Monitor and Network | Move the percent unit into the threshold label to prevent a separate line. Recheck the narrow monitor controls and light subnet planner. |
| Terminal panes | Repaint reattached panes and expose the tab title, endpoint and terminal number to accessibility tools. Preserve actual endpoint details when using aliases. |

Remaining manual coverage includes physical multi-monitor changes, assistive technology, forced colors, native file picker behavior and live-device interaction. The review did not certify compliance with an accessibility standard.
