# TawagTa — OAuth 2.0 Authentication & WebRTC Video Calling with BSL

> **Runtime:** Bonezegei Scripting Language (BSL) `v1.3.4`  
> **Starter Repository:** [`msuiit-ph/BSL_OAuth_and_WebRTC`](https://github.com/msuiit-ph/BSL_OAuth_and_WebRTC)  
> **Security & Transport:** HTTPS / WSS (TLS), OAuth 2.0 CSRF State Validation, `HttpOnly; Secure; SameSite=Lax` Cookies

---

## 1. Project Overview & Group Members

**TawagTa** is a multi-user WebRTC video calling and real-time chat web application built on **Bonezegei Scripting Language (BSL v1.3.4)**. The server implements **Google OAuth 2.0** and **GitHub OAuth** authorization code flows over HTTPS, issues `HttpOnly` encrypted session cookies, and coordinates peer-to-peer audio/video mesh connections and room-wide live chat over an authenticated WebSocket (`/signal`) channel for up to **8 simultaneous participants**.

### System Architecture

```mermaid
flowchart LR
    Browser["Browser Client (public/index.html, styles.css, app.js)"]
    BSL["BSL v1.3.4 HTTPS & WSS Server (app.bzg)"]
    Google["Google OAuth 2.0 (Accounts & OIDC UserInfo)"]
    GitHub["GitHub OAuth (Authorize & REST User API)"]
    Peers["Remote Peers (WebRTC P2P Audio/Video Mesh)"]

    Browser -- "1. GET /login/google or /login/github" --> BSL
    BSL -- "2. 302 Redirect + bsl_oauth_state Cookie" --> Google
    BSL -- "2. 302 Redirect + bsl_oauth_state Cookie" --> GitHub
    Google -- "3. Callback Code -> Token & Profile" --> BSL
    GitHub -- "3. Callback Code -> Token & Profile" --> BSL
    BSL -- "4. Set-Cookie: bsl_session (HttpOnly, Secure)" --> Browser
    Browser <-->|"5. WSS /signal (SDP, ICE, Media State, Chat)"| BSL
    Browser <-->|"6. Encrypted SRTP Audio/Video Streams"| Peers
```

### Group Members & Specific Contributions

| Member Name | GitHub Username | Specific Contributions |
| :--- | :--- | :--- |
| Shirley Mae Derong | `@shirleyderong` | Repository initialization, `.gitignore` & secret management, Google/GitHub OAuth setup, backend static routing & system integration |
| Teammate 2 | `@teammate2_username` | Login interface (`#login`) redesign, OAuth sign-in buttons, session loader (`#session-status`) & error alert (`#error`) states |
| Teammate 3 | `@teammate3_username` | Responsive 1–8 participant video grid (`#videos`), camera-off avatar fallbacks & active-speaker audio indicator |
| Teammate 4 | `@teammate4_username` | Docked call control bar (`#join`, `#leave`, `#video-toggle`, `#audio-toggle`) & live media-mute state synchronization |
| Teammate 5 | `@teammate5_username` | Real-time chat panel (`#chat-log`, `#chat-form`), message bubbles, responsive drawer, `README.md` report & demo recording |

---

## 2. Setup & Installation Instructions

### Step 1: Install / Upgrade Bonezegei Scripting Language (`v1.3.4`)

`app.bzg` uses BSL `v1.3.4` features including `try/catch` runtime error handling and JSON object key indexing.

- **Windows:**
  1. Uninstall any older version of Bonezegei Scripting Language from **Installed Apps**.
  2. Open the **Microsoft Store**, search for **Bonezegei Scripting Language**, and install **v1.3.4**.
- **Linux / GitHub Codespaces:**
  ```bash
  wget https://github.com/bonezegei/Bonezegei_Scripting_Language/raw/refs/heads/main/Release/Latest/Bonezegei-x86.deb
  sudo apt update && sudo apt install -y ./Bonezegei-x86.deb
  ```
- **Verify Version:**
  ```bash
  bonezegei --version
  ```

### Step 2: Secret Protection (`.gitignore` & `config.bzg`)

All OAuth client secrets (`config.bzg`) and SSL private keys (`cert/`, `*.pem`, `*.key`) are excluded from version control via `.gitignore`.

1. Copy `config.example.bzg` to create your local `config.bzg`:
   ```bash
   cp config.example.bzg config.bzg
   ```
2. Run `git status` to verify that `config.bzg` and `cert/` remain completely untracked before making any commits.

### Step 3: Configure Google & GitHub OAuth 2.0 Credentials

1. **Google Cloud Console (`https://console.cloud.google.com/`):**
   - Under **APIs & Services > OAuth consent screen**, configure an **External** app and add all group members under **Test users**.
   - Under **Credentials > Create Credentials > OAuth client ID**, choose **Web application** and add your Authorized Redirect URI:
     - Local: `https://localhost/google-callback`
     - Live / Codespaces: `<your-baseUrl>/google-callback`
2. **GitHub Developer Settings (`Settings > Developer settings > OAuth Apps > New OAuth App`):**
   - **Homepage URL:** `https://localhost` (or your live `baseUrl`)
   - **Authorization callback URL:** `https://localhost/github-callback` (or `<your-baseUrl>/github-callback`)
3. Update your local (gitignored) `config.bzg` with your credentials:
   ```javascript
   var googleClientId = "YOUR_ACTUAL_GOOGLE_CLIENT_ID";
   var googleClientSecret = "YOUR_ACTUAL_GOOGLE_CLIENT_SECRET";
   var githubClientId = "YOUR_ACTUAL_GITHUB_CLIENT_ID";
   var githubClientSecret = "YOUR_ACTUAL_GITHUB_CLIENT_SECRET";
   var baseUrl = "https://localhost";
   var googleRedirectUri = "https://localhost/google-callback";
   var githubRedirectUri = "https://localhost/github-callback";
   var certificatePath = "cert/cert.pem";
   var privateKeyPath = "cert/key.pem";
   ```

### Step 4: SSL/TLS Certificate Setup

WebRTC (`navigator.mediaDevices.getUserMedia`) and `Secure` session cookies require HTTPS.

- **Option A — Local Development (`https://localhost`):**
  Generate a 4096-bit RSA self-signed certificate inside `cert/`:
  ```bash
  mkdir -p cert
  openssl req -x509 -newkey rsa:4096 -keyout cert/key.pem -out cert/cert.pem -sha256 -days 365 \
    -nodes -subj "/CN=localhost" \
    -addext "subjectAltName=DNS:localhost,DNS:*.localhost,IP:127.0.0.1"
  ```
- **Option B — Live Production / GitHub Codespaces:**
  Update `baseUrl`, `googleRedirectUri`, and `githubRedirectUri` in `config.bzg` to match your HTTPS domain (and adjust the port / `server.enableTLS(...)` in `app.bzg` if TLS termination is handled by an upstream proxy).

### Step 5: Install Dependencies & Run the Server

```bash
# Install the BSL http package specified in package.json
bzg install

# Launch the HTTPS & WebSocket server
bzg run
```

Open `https://localhost` in your browser (on self-signed certificates, click **Advanced > Proceed to localhost**).

---

## 3. Code Implementation & UI Modifications

The frontend was redesigned from the starter single-file layout into a clean, modular three-file structure under `public/` while preserving all 17 core DOM `id` attributes (`#login`, `#app`, `#session-status`, `#error`, `#identity`, `#logout`, `#videos`, `#local`, `#join`, `#leave`, `#video-toggle`, `#audio-toggle`, `#status`, `#chat-log`, `#chat-form`, `#chat-input`, `#chat-send`):

```text
BSL_OAuth_and_WebRTC/
├── app.bzg               # BSL v1.3.4 HTTPS, OAuth 2.0 & WebSocket signaling server
├── config.example.bzg    # Committed template with safe placeholder values
├── package.json          # BSL project manifest & http dependency
├── .gitignore            # Excludes config.bzg, cert/, *.pem, *.key, and lib/
├── .gitattributes        # Linguist syntax highlighting override for *.bzg
└── public/
    ├── index.html        # Login view (#login) & Conference workspace (#app) markup
    ├── styles.css        # Utilitarian light-surface UI & 1–8 participant grid layout
    └── app.js            # OAuth session checks, WebRTC mesh, audio meter & live chat
```

### A. Backend Static Asset Routing (`app.bzg`)

`server.get` in `app.bzg` was updated with explicit allow-listed routes for `/styles.css` (`text/css`) and `/app.js` (`application/javascript`) while preserving strict `Cache-Control: no-store`, OAuth CSRF state validation (`server.oauthValidateState()`), and `Origin == baseUrl` checks on `/logout` and `/signal`:

```javascript
server.get = function (path, request) {
    server.addHeader("Cache-Control: no-store");
    if (path == "/") {
        server.sendFile("public/index.html");
    } else if (path == "/styles.css") {
        server.sendFile("public/styles.css");
    } else if (path == "/app.js") {
        server.sendFile("public/app.js");
    } else if (path == "/login/google") {
        if (server.oauthStart("https://accounts.google.com/o/oauth2/v2/auth",
            googleClientId, googleRedirectUri, "openid email profile") != 1) {
            server.sendResponse("Could not start Google login.", "text/plain", 500);
        }
    } else if (path == "/login/github") {
        if (server.oauthStart("https://github.com/login/oauth/authorize",
            githubClientId, githubRedirectUri, "read:user") != 1) {
            server.sendResponse("Could not start GitHub login.", "text/plain", 500);
        }
    }
    // ...
};
```

### B. Redesigned Sign-In View, Session Loader & Error Banner (`#login`, `#session-status`, `#error`)

- **Focused Sign-In Card (`#login`):** Presents a distraction-free authentication card over a subtle `1px` dot-grid background (`#f5f6f8`), paired with a top header bar displaying the **TawagTa** brand mark and room capacity (`Up to 8 participants`).
- **OAuth Sign-In Controls:** Styled **Continue with Google** (`/login/google`) and **Continue with GitHub** (`/login/github`) action buttons with inline SVG logos and clear contrast.
- **Loading & Error States:** `#session-status` renders a centered spinner badge while `/api/me` verifies the session cookie; `#error` provides a dismissible top alert banner for network or authentication errors.

### C. Top Header, Dynamic 1–8 Participant Video Stage & Control Bar (`#app`)

- **Top Navigation Bar:** Displays TawagTa branding, a live tabular call timer (`#call-timer`), a color-coded status indicator pill (`#status` + `1 / 8` participant counter), the signed-in user's avatar, display name, and detected OAuth provider (`#identity`), and a styled **Log out** button (`#logout`).
- **Dynamic 1–8 Participant Video Grid (`#videos`):** `updateGridMetrics()` sets `data-count="1"` through `"8"` on `#videos` as participants join or leave, automatically adapting the CSS Grid layout from a solo stage up to a `4×2` eight-peer grid:
  ```css
  .videos[data-count="1"] { grid-template-columns: minmax(0, 860px); }
  .videos[data-count="2"] { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .videos[data-count="3"],
  .videos[data-count="4"] { grid-template-columns: repeat(2, minmax(0, 1fr)); grid-auto-rows: minmax(0, 1fr); }
  .videos[data-count="5"],
  .videos[data-count="6"] { grid-template-columns: repeat(3, minmax(0, 1fr)); grid-auto-rows: minmax(0, 1fr); }
  .videos[data-count="7"],
  .videos[data-count="8"] { grid-template-columns: repeat(4, minmax(0, 1fr)); grid-auto-rows: minmax(0, 1fr); }
  ```
- **Camera-Off Avatar Fallbacks, Media State Sync & Active Speaker Indicator:**
  - Toggling `#video-toggle` or `#audio-toggle` broadcasts `{ type: "media", video, audio }` across the signaling channel so remote peers immediately switch to a clean **Avatar Fallback** when a camera is turned off and show a red muted-mic badge when muted:
    ```javascript
    function broadcastLocalMediaState() {
      if (!socket || socket.readyState !== WebSocket.OPEN) return;
      for (const id of participants.keys()) {
        sendSignal(id, { type: "media", video: enabled.video, audio: enabled.audio });
      }
    }
    ```
  - Web Audio API (`AudioContext` + `AnalyserNode`) computes real-time RMS audio levels on local and remote streams to highlight active speakers with a `2px` green outline and animated equalizer bars.
  - Graceful media device fallback allows participants without an available camera/microphone to join in audio-only or avatar + chat mode.
- **Docked Control Bar:** Groups `#audio-toggle`, `#video-toggle`, `#join`, `#leave`, and `#chat-toggle` with clear `aria-pressed="true"` (active) vs `aria-pressed="false"` (soft-red `#fef2f2` / `#dc2626` muted) states and dual on/slashed SVG icons.

### D. Real-Time Chat Sidebar & Responsive Mobile Drawer (`#chat-log`, `#chat-form`)

- **Distinct Message Bubbles:** Outgoing messages (`is-self`) render right-aligned in solid blue (`#2563eb`) bubbles with `"You"` and a `HH:MM` timestamp; incoming messages (`is-peer`) render left-aligned in light neutral (`#f3f4f6`) bubbles alongside the sender's OAuth avatar and display name.
- **Responsive Drawer Behavior:** Join/leave room notices appear inline in `#chat-log`. On viewports `<= 920px`, `#chat-panel` converts into a slide-over drawer with a backdrop overlay and an automatic unread counter (`#chat-unread`) on `#chat-toggle`.

---

## 4. Terminal Output Logs

### Verify BSL Runtime (`v1.3.4`)

```text
$ bonezegei --version
Bonezegei Script Interpreter v1.3.4
Author: Jofel A. Batutay (Bonezegei)
Build Version: v1.3.4a (New Repo)
Platform: Windows
```

### Install Dependencies (`bzg install`)

```text
$ bzg install
Reading dependencies from package.json...
  Installed   'http' for arch=x86
```

### Start HTTPS / WSS Server (`bzg run`)

```text
$ bzg run
Running 1 script(s) concurrently...
[bzg run] Starting 'start': bonezegei app.bzg
Open https://localhost
```

---

## 5. Application Screenshots

> Place your captured screenshots in the `screenshots/` folder using the filenames below so they render directly on GitHub:

### 1. Redesigned Login Screen (`#login`)
![Redesigned Login Screen](screenshots/login.png)

### 2. Authenticated Session via Google OAuth 2.0
![Google OAuth Session](screenshots/google-auth.png)

### 3. Authenticated Session via GitHub OAuth
![GitHub OAuth Session](screenshots/github-auth.png)

### 4. Active Multi-User WebRTC Video Call & Real-Time Chat
![Multi-User Video Call and Real-Time Chat](screenshots/group-call.png)
