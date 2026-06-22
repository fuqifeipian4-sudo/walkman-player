const { app, BrowserWindow, ipcMain, shell } = require('electron');
const https = require('https');
const querystring = require('querystring');

// ==========================================
// YOUR SPOTIFY DASHBOARD CREDENTIALS
// ==========================================
// Keep your real values here locally.
// For production, use PKCE instead of shipping a client secret in Electron.
const CLIENT_ID = 'Your Spotify client ID';
const CLIENT_SECRET = 'Your Spotify client secret';
const REDIRECT_URI = 'Your Spotify redirect URI';

let mainWindow;

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 600,
    height: 175,
    frame: false,
    transparent: true,
    resizable: false,
    webPreferences: {
      nodeIntegration: true,
      contextIsolation: false
    }
  });

  mainWindow.loadFile('index.html');

  shell.openExternal('spotify:').catch((err) => {
    console.log('Spotify might not be installed, or URI scheme failed:', err);
  });
}

ipcMain.handle('get-spotify-token', () => {
  return new Promise((resolve) => {
    let authCompleted = false;

    const authWindow = new BrowserWindow({
      width: 500,
      height: 650,
      show: true,
      webPreferences: {
        nodeIntegration: false,
        contextIsolation: true
      }
    });

    const userAgent =
      'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) ' +
      'AppleWebKit/537.36 (KHTML, like Gecko) ' +
      'Chrome/124.0.0.0 Safari/537.36';

    const authUrl =
      'https://accounts.spotify.com/authorize?' +
      querystring.stringify({
        response_type: 'code',
        client_id: CLIENT_ID,
        scope: [
          'user-modify-playback-state',
          'user-read-playback-state',
          'user-read-currently-playing'
        ].join(' '),
        redirect_uri: REDIRECT_URI,
        show_dialog: true
      });

    const finishAuth = async (targetUrl) => {
      if (!targetUrl || !targetUrl.startsWith(REDIRECT_URI)) return;

      authCompleted = true;

      try {
        const urlObj = new URL(targetUrl);
        const code = urlObj.searchParams.get('code');
        const error = urlObj.searchParams.get('error');

        if (!authWindow.isDestroyed()) {
          authWindow.close();
        }

        if (error) {
          console.error('Spotify auth error:', error);
          resolve(null);
          return;
        }

        if (!code) {
          console.error('No Spotify code found in callback URL.');
          resolve(null);
          return;
        }

        const token = await exchangeCodeForToken(code);
        resolve(token);
      } catch (err) {
        console.error('Failed during Spotify auth callback:', err);
        resolve(null);
      }
    };

    authWindow.webContents.on('will-redirect', (event, targetUrl) => {
      if (targetUrl.startsWith(REDIRECT_URI)) {
        event.preventDefault();
        finishAuth(targetUrl);
      }
    });

    authWindow.webContents.on('will-navigate', (event, targetUrl) => {
      if (targetUrl.startsWith(REDIRECT_URI)) {
        event.preventDefault();
        finishAuth(targetUrl);
      }
    });

    authWindow.webContents.on(
      'did-fail-load',
      (event, errorCode, errorDescription, validatedURL) => {
        if (validatedURL && validatedURL.startsWith(REDIRECT_URI)) {
          finishAuth(validatedURL);
        }
      }
    );

    authWindow.on('closed', () => {
      if (!authCompleted) {
        resolve(null);
      }
    });

    authWindow.loadURL(authUrl, { userAgent });
  });
});

function exchangeCodeForToken(code) {
  return new Promise((resolve) => {
    const postData = querystring.stringify({
      grant_type: 'authorization_code',
      code,
      redirect_uri: REDIRECT_URI
    });

    const authHeader = Buffer.from(`${CLIENT_ID}:${CLIENT_SECRET}`).toString('base64');

    const options = {
      hostname: 'accounts.spotify.com',
      port: 443,
      path: '/api/token',
      method: 'POST',
      headers: {
        Authorization: `Basic ${authHeader}`,
        'Content-Type': 'application/x-www-form-urlencoded',
        'Content-Length': Buffer.byteLength(postData)
      }
    };

    const req = https.request(options, (res) => {
      let data = '';

      res.on('data', (chunk) => {
        data += chunk;
      });

      res.on('end', () => {
        try {
          const parsed = JSON.parse(data);

          if (parsed.access_token) {
            resolve(parsed.access_token);
          } else {
            console.error('Spotify token response did not include access_token:', parsed);
            resolve(null);
          }
        } catch (err) {
          console.error('Failed to parse token response:', data);
          resolve(null);
        }
      });
    });

    req.on('error', (err) => {
      console.error('Token request network error:', err);
      resolve(null);
    });

    req.write(postData);
    req.end();
  });
}

app.whenReady().then(createWindow);

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
