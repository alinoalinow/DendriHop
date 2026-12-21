# User guide

1. Launch the Windows app and select **Command Prompt** to try a local session. Open PowerShell in a second tab. Choose a split layout and click either pane to move the input focus.
2. Open the SSH editor. Enter the hostname, port and username, choose authentication, review advanced settings and save the profile. Compare the first host key fingerprint with a value received independently from the server owner. Stop if it changes unexpectedly.
3. In a connected SSH tab choose **Files** for SFTP and SCP, or **Tunnels** to forward a port. Use disposable files for your first transfer. Check the destination and integrity result before deleting any source data.
4. Save the layout through **Workspaces**. Restoring opens new processes and prompts for remote reconnection. Unsaved processes and shell output do not resume.
5. Under **Operations**, choose **Monitor** for connected Linux machines, **Toolbox** for an authorized endpoint, or **Assistant** for optional external requests. The [operations guide](README.md#operations) lists dependencies.
6. In **Automation**, choose This PC and preview System overview. Check the intended targets before approving. Mark production machines manually. Scripts are stored in plain text and can only be copied.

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
