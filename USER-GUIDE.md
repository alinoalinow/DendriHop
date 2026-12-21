# User guide

1. Launch the Windows app and select **Command Prompt** to try a local session. Open PowerShell in a second tab. Choose a split layout and click either pane to move the input focus.
2. Open the SSH editor. Enter the hostname, port and username, choose authentication, review advanced settings and save the profile. Compare the first host key fingerprint with a value received independently from the server owner. Stop if it changes unexpectedly.
3. In a connected SSH tab choose **Files** for SFTP and SCP, or **Tunnels** to forward a port. Use disposable files for your first transfer. Check the destination and integrity result before deleting any source data.
4. Save the layout through **Workspaces**. Restoring opens new processes and prompts for remote reconnection. Unsaved processes and shell output do not resume.
5. Under **Operations**, choose **Monitor** for connected Linux machines, **Toolbox** for an authorized endpoint, or **Assistant** for optional external requests. The [operations guide](README.md#operations) lists dependencies.
6. In **Automation**, choose This PC and preview System overview. Check the intended targets before approving. Mark production machines manually. Scripts are stored in plain text and can only be copied.

## Home and session controls

Home leaves sessions running. Choose Customize to show or hide dashboard sections, change interface theme or start directly in SSH settings. Expand explorer sections with their headings. The dot on a saved item indicates an open session for that profile. It does not check network reachability.

Drag a tab onto another tab to reorder. With a tab button focused, Alt+Shift+Left or Right also moves it. Drop a different session onto the left, right, top or bottom of a terminal to split toward that edge. The split toolbar also works without dragging. Under Settings → Terminal, choose a temporary palette and icon for the active session. Settings → Shortcuts lets you reassign five Ctrl+Shift combinations.

Files stays attached to the numbered SSH session shown in its heading even while switching tabs. Close the panel before closing that session. On compact displays the panel temporarily hides the explorer. Use Home or Quick Open to switch sessions.

Choose Customize → Privacy → Review every terminal paste to confirm even simple text in open and new tabs. The 64 KiB limit still applies. If a preview is hidden, cancel and inspect the clipboard at its source. Approval sends the full original text.

To stop using a saved SSH credential, uncheck Remember credential in the connection editor. Save the same profile to remove the stored copy. Closing without saving leaves the stored copy available next time.

Snippets opens the script library. Under Customize → Privacy, enable “Keep copied scripts in memory” to turn on history. It starts off. With history enabled, Copied commands holds up to 20 distinct non-parameterized script copies in memory until cleared, disabled or the window closes. Choosing a history item replaces the editor text without executing it. Saved scripts use plain text. Keep secrets out of scripts, history and the clipboard.

## Troubleshooting journal

Choose Automation → Journal or search Quick Open for Troubleshooting journal. Storage starts off. Select 7, 30 or 90 days to keep up to 100 entries on this PC. Title a note with a device alias, then enter symptoms, observations or a resolution. Choose Note, Incident, Resolved or Workflow. Save explicitly before switching tabs, selecting a different entry or leaving the panel. Search matches titles and bodies. Select a saved entry to edit or delete it. Editing resets its retention clock.

The timeline shows newest edits first. Expired records are removed on the next journal read or change. Shortening retention can remove older entries. Selecting Storage off and confirming clears all entries. Reopen the journal if another window changed it. Verify historical information before relying on it.

After running a workflow, review counts and suggestions. Select failed targets selects connected targets that had any check fail after retries. Review the current plan, service name and production flags, then preview and approve again. The entire reviewed plan runs on those targets. Skipped counts cover conditional skips only. Checks never started after stopping are excluded. Draft journal entry copies counts, outcome and general advice into an editor. Add a description and save only if appropriate.

In Operations → Assistant expand Offline troubleshooting. Type a short symptom without secrets. The rule-based helper offers a suggested check and clears when leaving Assistant. This field is separate from the GPT and MCP controls. External requests still require explicit review.

## Network planning

Use Operations → Network, or search Quick Open for Network planner. Start with 192.0.2.10/24. Compare with 192.0.2.64/26 to see containment. Select /26 as the child prefix to list the four subnets. Selecting a child makes it the new parent. Enter the original address again to return. Export page saves a plain text summary and the currently displayed child networks only. Keep these reports private.

A bare address denotes one host. IPv4 /31 assumes point-to-point links and /32 denotes a single endpoint. IPv6 ranges include all addresses, without a broadcast address. Counts do not account for provider reservations or site policies.

Choose View saved IPs to find matching numeric addresses without DNS. Clear the subnet checkbox to include hostnames and serial devices. Inventory shows saved paths, including jump hosts and proxies. The Open indicator matches SSH profile ID, host, port and username or a device profile ID. Changes to settings after connecting can differ from a live session. Unknown means no matching session is recorded. Selecting a row opens its editor for review. No connection is started.

## Finding sessions and profiles

Use Quick Open in the header or press Ctrl+Shift+P. Filter by name, hostname or category. The first 100 matches are shown. Select a result with the arrow keys and press Enter. Escape dismisses the menu. Choosing a local shell starts it, while selecting an SSH profile opens the editor for review.

The sidebar shows saved SSH entries in pages of 60. Use Find connections or Show more. Tab to the sidebar separator and use Left and Right to resize it. The connection editor shows the destination as you type. The Save and Connect buttons remain available when scrolling compact windows.

## Common problems

| Symptom | Action |
|---|---|
| Blank window | Check WebView2 installation and restart the app. |
| Cannot authenticate | Verify host identity first, then the username, key file, agent and server policy. |
| Unexpected host key | Contact the administrator. Replace a saved pin only after independent verification. |
| Missing metrics | Check that the Linux account can use SSH exec and read procfs. |
| Missing tool | Install the named client, check PATH and restart. |
| Transfer interrupted | Confirm the remote file and local partial match before resuming. |
| Assistant denied | Review the destination, permissions and supplied credential. Normal terminal operations work without it. |

See [settings](SETTINGS-REFERENCE.md), [device consoles](README.md#device-consoles), [transfer recovery](README.md#continuing-a-transfer) and [security](SECURITY.md).

## Working with multiple terminals

The sidebar groups sessions by SSH folder, SSH, Devices or Local. Expand a group to see the tab numbers. To regroup a session, select its tab, open Settings → Terminal and enter a session group. Use the same name on another session to group them together. Clear the field to return to automatic grouping. Settings → Terminal also lets you rename a tab and pin it in Home and the sidebar. Saving a layout preserves tab names, custom groups and pins. The numbered tab strip retains its order.

Press Ctrl+Shift+1 through 8 in a terminal or on Home to select a tab by its position. Ctrl+Shift+Page Up and Ctrl+Shift+Page Down wrap around the tab strip. Reordering tabs changes their numbers.

In Settings → Terminal, enable screen reader mode for accessible terminal output or increase text contrast. Cursor shape, blinking and line height apply to local shells and device consoles. SSH sessions retain their own cursor and line height settings.

To move the whole window, restore it from maximized or full-screen mode. Open Settings → Interface → Move window to next display. If Windows reports only one display, the window stays put. Use Windows snapping to fit a smaller monitor. Both panes refresh after the display scale changes.

## Network management

Open **Operations → Network**. Inventory totals cover all saved profiles. Search and subnet filters affect the list below the totals. Select a row to review its connection settings. An open profile can still have an idle or stalled session.

In **Topology**, start at This PC. Select a neighbor or use Focus node to navigate. Each view shows up to six adjacent links per page. Saved routes reflect configured jump hosts and proxies. They do not describe physical wiring.

Choose a local .gns3 file to see the project's own links. The map accepts up to 8 MiB, 1,000 nodes and 4,000 links. Select a node with an assigned Telnet port and choose Review console. Verify the port and supply the host for remote compute nodes. Telnet is unencrypted. Use Device console → GNS3 for portable .gns3project archives. The project map is temporary.

### Compare configurations

1. Save a profile, then open **Backups** and choose its device label.
2. Paste sanitized text or import a UTF-8 file. Select Save version. Each version can contain up to 24 KiB and 1,200 lines. Remove credentials first.
3. Select Use as baseline beside an earlier version. Load another version into the editor or paste a draft and choose Compare with draft. The left and right numbers identify the old and new lines. Plus and minus signs mark additions and removals.
4. Clear the editor after review. Changing devices or leaving Backups discards drafts. Delete removes a saved version after confirmation. Up to 200 versions can be retained across all devices.

Versions are grouped by name, protocol and endpoint. Matching labels share a history. Renaming or removing a profile leaves previous versions under the old label. Versions stay in the local Windows account. No device configuration is fetched or applied automatically.

### Health and events

Select **Events** in the footer or **Health** under Network. Open this view to refresh session state, received byte counts and time since the last terminal output every second. Silence alone does not establish an outage. The event list holds up to 100 session and backup events in this window. Clear notifications to empty the list. Closing the window also clears it.

## Workspace backups

1. Save a layout in Workspaces. Expand Back up or import workspaces and select Save backup. Keep the JSON file private. It includes device settings, layout and tab names, groups, pins and SSH endpoint references. It omits credentials, key paths, snippets, scrollback, live processes and configuration versions.
2. To recover entries, choose Import JSON. Review the proposed additions. Matching entries are skipped. Conflicting layouts, conflicting devices or SSH references without the same ID, name, host and port stop the import. Recreate missing SSH profiles separately. A backup is limited to 1 MiB, 200 layouts and 1,000 devices.
3. Select Import new entries. Nothing connects automatically. Select Restore on a layout to open new local shells and review any remote connections.

## Finding and organizing work

Use Customize → Interface to show session and profile widgets or place Tools first. Select a count for a shortcut. Quick Open accepts terms in any order, such as “lab 22 ssh”. Use arrow keys to navigate all results or page through them. Selecting a workspace highlights it for review.

In Snippets, search by name or body. Choose a saved script and select Favorite. Favorites appear first. Use Favorites only to narrow the list. Duplicate copies the current editor text into a new draft. Check the name and select Save. New script clears the editor. Scripts remain plain text. Avoid sensitive values in commands and labels.
