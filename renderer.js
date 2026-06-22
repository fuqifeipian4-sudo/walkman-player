const { ipcRenderer } = require('electron');

let accessToken = null;
let updateInterval = null;

const SPOTIFY_API_BASE = 'https://api.spotify.com/v1';

async function initSpotify() {
  const trackInfo = document.getElementById('track-info');
  trackInfo.innerText = 'Click Orb to Login...';

  accessToken = await ipcRenderer.invoke('get-spotify-token');

  if (accessToken) {
    trackInfo.innerText = 'Connected!';
    await updateCurrentTrack();

    if (updateInterval) {
      clearInterval(updateInterval);
    }

    updateInterval = setInterval(updateCurrentTrack, 3000);
  } else {
    trackInfo.innerText = 'Connection Failed.';
  }
}

async function updateCurrentTrack() {
  if (!accessToken) return;

  try {
    const response = await fetch(`${SPOTIFY_API_BASE}/me/player/currently-playing`, {
      headers: {
        Authorization: `Bearer ${accessToken}`
      }
    });

    if (response.status === 200) {
      const data = await response.json();

      if (data && data.item) {
        const trackName = data.item.name;
        const artistName = data.item.artists?.[0]?.name || 'Unknown Artist';

        document.getElementById('track-info').innerText =
          `${trackName} - ${artistName}   •   `;
      } else {
        document.getElementById('track-info').innerText = 'No Track Playing';
      }
    } else if (response.status === 204) {
      document.getElementById('track-info').innerText = 'Spotify Paused';
    } else if (response.status === 401) {
      document.getElementById('track-info').innerText = 'Login Expired';
      accessToken = null;
    } else {
      const errorText = await response.text();
      console.error('Error fetching current track:', response.status, errorText);
      document.getElementById('track-info').innerText = 'Could Not Read Track';
    }
  } catch (err) {
    console.error('Error updating track:', err);
    document.getElementById('track-info').innerText = 'Spotify Error';
  }
}

async function sendSpotifyCommand(endpoint, method = 'POST') {
  if (!accessToken) {
    await initSpotify();
    return;
  }

  try {
    const response = await fetch(`${SPOTIFY_API_BASE}/me/player/${endpoint}`, {
      method,
      headers: {
        Authorization: `Bearer ${accessToken}`
      }
    });

    if (!response.ok && response.status !== 204) {
      const errorText = await response.text();
      console.error(`Spotify command failed: ${endpoint}`, response.status, errorText);

      if (response.status === 401) {
        document.getElementById('track-info').innerText = 'Login Expired';
        accessToken = null;
      } else if (response.status === 403) {
        document.getElementById('track-info').innerText = 'Spotify Premium Required';
      } else if (response.status === 404) {
        document.getElementById('track-info').innerText = 'No Active Spotify Device';
      }
    }

    setTimeout(updateCurrentTrack, 400);
  } catch (err) {
    console.error(`Error sending command ${endpoint}:`, err);
  }
}

document.getElementById('btn-play').addEventListener('click', () => {
  if (!accessToken) {
    initSpotify();
  } else {
    const currentStatus = document.getElementById('track-info').innerText;
    const isPaused =
      currentStatus.includes('Paused') ||
      currentStatus.includes('Connected') ||
      currentStatus.includes('No Track Playing');

    sendSpotifyCommand(isPaused ? 'play' : 'pause', 'PUT');
  }
});

document.getElementById('btn-next').addEventListener('click', () => {
  sendSpotifyCommand('next', 'POST');
});

document.getElementById('btn-prev').addEventListener('click', () => {
  sendSpotifyCommand('previous', 'POST');
});

// Start app listener on mount
initSpotify();