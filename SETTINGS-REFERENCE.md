# SSH settings in DendriHop 0.7.0

The comparison uses the [PuTTY 0.79 configuration manual](https://the.earth.li/~sgtatham/putty/0.79/htmldoc/Chapter4.html). All SSH profile settings are applied when opening a session. Save persists the current values. Connect opens the current draft. Changes to a saved profile take effect on the next connection.

## Session and authentication

| PuTTY area | DendriHop field | Default and behavior |
| --- | --- | --- |
| Session | Host, port | DNS name or unbracketed IPv4/IPv6 address. SSH-2 uses port 22 by default, range 1–65535. |
| Connection → Data | Username | Required. Enter the remote account. |
| SSH → Auth | Authentication | Password by default. Private key uses the local file supplied under Session. |
| SSH → Credentials | Key path, passphrase | Enter an absolute drive path to a key file up to 1 MiB. Tested with a passphrase-protected OpenSSH Ed25519 key. |
| Saved Sessions | Name, folder, favorite | Name required for Save. Folder is a searchable label. Favorites appear first. |
| Credentials | Remember | Off by default. Save uses current-user DPAPI. Changing the endpoint, account, key path or fingerprint pin requires a fresh credential or removal of the old one. |

## Network

| PuTTY area | DendriHop field | Default and behavior |
| --- | --- | --- |
| Connection | Connect timeout | 15 seconds, range 1–120. Includes DNS, TCP and SSH negotiation. |
| Auth | Authentication timeout | 45 seconds, range 1–300. Includes opening the session and shell. |
| Connection | SSH keepalive | 30 seconds. Set 0 to disable or choose up to 3,600 seconds. |
| Connection | Missed keepalives | 3, range 1–10. Passed to the SSH client keepalive limit. |
| Connection | IP family | Automatic. IPv4 and IPv6 filter the resolved addresses. |
| Connection | TCP_NODELAY | Enabled. Disables Nagle’s algorithm on the TCP stream. |
| Connection | TCP keepalive | Enabled. Uses Windows socket timers independently of SSH keepalive. |

## SSH and host keys

| PuTTY area | DendriHop field | Default and behavior |
| --- | --- | --- |
| SSH → Kex | Key exchange | Library order. Selecting one moves it to the front of the enabled list. |
| SSH → Cipher | Cipher | Library order. The selected cipher is preferred and other enabled algorithms remain available. |
| SSH → Host Keys | Host key | Library order with legacy ssh-rsa excluded. Separate from the user's authentication key. |
| SSH → Kex | Rekey interval | 60 minutes, range 1–1,440. |
| SSH → Kex | Rekey data | 1,024 MiB per direction, range 1–1,024. The first reached threshold triggers rekeying. |
| SSH → Host Keys | Fingerprint pin | Optional exact OpenSSH SHA256 fingerprint. A supplied pin must also agree with any previously trusted key. |
| SSH | Compression | Off by default. When enabled the client prefers delayed compression, then zlib, then uncompressed traffic. |
| Host keys | Trusted servers | One fingerprint per hostname and port, shared across profiles. First-use trust requires confirmation or a matching explicit pin. Forgetting a key also clears associated saved credentials. |

**SSH details** shows the initial host fingerprint, negotiated host key algorithm, key exchange and outbound cipher. Reset negotiation defaults restores algorithm preferences, compression and rekey thresholds while preserving the explicit fingerprint pin.

## Terminal

| PuTTY area | DendriHop field | Default and behavior |
| --- | --- | --- |
| SSH → TTY | Request pseudo-terminal | On. Requests a PTY and reports terminal size changes. When off, DendriHop requests a shell without a PTY. |
| Connection → Data | Terminal type | xterm-256color, xterm, vt100 or linux. The first is the default. Sent with a PTY request. |
| Window | Scrollback | 5,000 lines, range 0–50,000. |
| Appearance | Cursor | Block, bar or underline. Block is the default. |
| Appearance | Blink cursor | On by default. |
| Keyboard | Control-H | Off. Enable to send a backspace byte for the unmodified Backspace key. |
| Terminal | Carriage return on line feed | Off. When enabled, xterm.js moves the cursor to column one on line feed. |
| Appearance | Font size | Global or 10–26 pixels. |
| Colours | Palette | Global, Graphite, Midnight or Paper. |

## Additional controls in 0.7.0

Serial has port refresh, line controls, 8N1 presets, signal status and break. GNS3 supports single-topology portable archives, search and saving matching local profiles. All transfers require full SHA-256 verification. See the [usage guide](README.md).

## Additional controls in 0.6.0

Use Resume SFTP for transfers that may be interrupted. Device console now supports a GNS3 project node picker and a custom command generator. See the [usage guide](README.md) for limitations.

## Additional controls in 0.5.0

The header contains split controls and named workspaces. Device profiles are saved in Device console. File transfer progress and cancellation appear in Files during copying. See the [usage guide](README.md).

## Additional controls in 0.4.0

The sidebar opens Serial, Raw TCP, Telnet and GNS3 consoles. Connected SSH tabs expose Files and Tunnels. See the [usage guide](README.md) for transfer behavior and forwarding directions.

## Additional controls in 0.3.0

| Area | Behavior |
| --- | --- |
| Session → Agent | Windows OpenSSH named pipe or Pageant. Provide the public identity SHA256 fingerprint to limit selection. Otherwise up to four identities are attempted. Agent forwarding is disabled. |
| Session → Keyboard-interactive | Server challenges support multiple rounds within the authentication timeout. All answers are masked. This standalone method does not automatically combine a public key with a second method. |
| Proxy → HTTP CONNECT or SOCKS5 | Supply host and port. The proxy resolves destination hostnames. IP family selection applies to the proxy endpoint. Proxy login and proxy chains are unsupported. |
| Proxy → SSH jump host | One direct saved profile with an existing trusted fingerprint. Use a remembered password, key or agent. The destination connection timeout covers establishing the jump. |
| Terminal → Contrast and line height | Contrast 0 uses the standard ratio, or choose 1–21. Line height 0 uses normal height. Values 10–20 set 1.0–2.0 times normal height. |
| Terminal → Mouse and alternate screen | Optional filters suppress matching DEC private mode enable requests, including other flags in the same request. |
| Import → Current Windows account | Previews PuTTY SSH registry profiles individually. Maps destination, user, key path, supported proxy, terminal type, TCP options, keepalive, compression, PTY, scrollback, cursor, font size and keyboard settings. Unsupported proxy types block copying. Other unmatched settings use DendriHop defaults. |

## Verification and coverage limits

The executable integration test exercised a saved profile, first-use verification, changed-key rejection before authentication, password success and rejection, encrypted Ed25519 key login, AES-256-CTR selection, VT100 terminal metadata, PTY resizing, interactive echo, vault removal and profile deletion. Rust tests covered preference persistence, DPAPI tampering, destination binding, validation, rekey settings and local sessions. The remaining options are wired to the client or renderer and have partial test coverage.

The importer was tested with an isolated Windows registry fixture. The executable used HTTP and SOCKS5 handshake fixtures, an SSH channel carrying a second SSH session, a keyboard-interactive challenge, and a private Windows named pipe with a synthetic signing agent. Live Pageant and the installed OpenSSH agent service were not exercised.

Arbitrary algorithm ordering, GSSAPI, host certificates, X11 and full PuTTY terminal emulation are outside this build. The current connection editor accepts a typed key path. This build has no automatic reconnection or command replay.
