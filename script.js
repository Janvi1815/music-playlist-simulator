const SAMPLE_TRACKS = [
  {
    id: 1,
    title: "SoundHelix Track 1",
    artist: "Sample Stream",
    src: "https://www.soundhelix.com/examples/mp3/SoundHelix-Song-1.mp3"
  },
  {
    id: 2,
    title: "SoundHelix Track 2",
    artist: "Sample Stream",
    src: "https://www.soundhelix.com/examples/mp3/SoundHelix-Song-2.mp3"
  }
];

let wasmApi = null;
let nextId = 3;

const audio = document.getElementById("audioPlayer");
const disc = document.getElementById("disc");
const playPauseBtn = document.getElementById("playPauseBtn");
const progressBar = document.getElementById("progressBar");
const volumeBar = document.getElementById("volumeBar");
const searchInput = document.getElementById("searchInput");

function fmtTime(sec) {
  if (!Number.isFinite(sec) || sec < 0) return "0:00";
  const m = Math.floor(sec / 60);
  const s = Math.floor(sec % 60).toString().padStart(2, "0");
  return `${m}:${s}`;
}

function readPlaylistFromC() {
  const jsonPtr = wasmApi.get_playlist_json();
  return JSON.parse(UTF8ToString(jsonPtr));
}

function render(shouldLoadAudio = false) {
  const data = readPlaylistFromC();
  const filter = searchInput.value.trim().toLowerCase();
  const listEl = document.getElementById("playlistView");
  document.getElementById("songCount").textContent = data.songs.length;

  const activeSong = data.songs.find((s) => s.id === data.currentId) || null;
  document.getElementById("currentTitle").textContent = activeSong ? activeSong.title : "No song selected";
  document.getElementById("currentArtist").textContent = activeSong
    ? `${activeSong.artist} · ID #${activeSong.id}`
    : "Add a song or select from the list";

  if (activeSong && shouldLoadAudio && audio.src !== activeSong.src) {
    audio.src = activeSong.src;
    audio.play().catch(() => {});
  } else if (!activeSong) {
    audio.pause();
    audio.removeAttribute("src");
  }

  listEl.innerHTML = "";
  data.songs
    .filter((s) => !filter || s.title.toLowerCase().includes(filter) || s.artist.toLowerCase().includes(filter))
    .forEach((song) => {
      const li = document.createElement("li");
      li.className = `track-item ${song.id === data.currentId ? "active" : ""}`;

      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "track-select";
      btn.textContent = `${song.title} — ${song.artist}`;
      btn.addEventListener("click", () => {
        wasmApi.set_current_by_id(song.id);
        audio.src = song.src;
        audio.play().catch(() => {});
        render(false);
      });

      const del = document.createElement("button");
      del.type = "button";
      del.className = "danger";
      del.textContent = "Delete";
      del.addEventListener("click", () => {
        wasmApi.delete_song(song.id);
        render(true);
      });

      li.append(btn, del);
      listEl.appendChild(li);
    });
}

function initWasmBindings() {
  wasmApi = {
    add_song: Module.cwrap("add_song", "number", ["number", "string", "string", "string"]),
    delete_song: Module.cwrap("delete_song", "number", ["number"]),
    play_current_song: Module.cwrap("play_current_song", "number", []),
    next_song: Module.cwrap("next_song", "number", []),
    prev_song: Module.cwrap("prev_song", "number", []),
    set_current_by_id: Module.cwrap("set_current_by_id", "number", ["number"]),
    search_song: Module.cwrap("search_song", "number", ["string"]),
    get_playlist_json: Module.cwrap("get_playlist_json", "number", [])
  };

  SAMPLE_TRACKS.forEach((t) => wasmApi.add_song(t.id, t.title, t.artist, t.src));
  document.getElementById("wasmStatus").textContent = "WASM Ready";
  render(false);
}

if (typeof Module !== "undefined") {
  Module.onRuntimeInitialized = initWasmBindings;
}

document.getElementById("addSongForm").addEventListener("submit", (e) => {
  e.preventDefault();
  const title = document.getElementById("songTitle").value.trim();
  const artist = document.getElementById("songArtist").value.trim();
  const src = document.getElementById("songSrc").value.trim();
  if (!title || !src || !wasmApi) return;
  wasmApi.add_song(nextId++, title, artist, src);
  e.target.reset();
  render(false);
});

playPauseBtn.addEventListener("click", () => {
  const id = wasmApi.play_current_song();
  if (id === -1) return;
  const data = readPlaylistFromC();
  const song = data.songs.find((s) => s.id === id);
  if (!song) return;
  if (!audio.src || audio.src !== song.src) audio.src = song.src;
  audio.paused ? audio.play().catch(() => {}) : audio.pause();
});

document.getElementById("nextBtn").addEventListener("click", () => {
  wasmApi.next_song();
  render(true);
});

document.getElementById("prevBtn").addEventListener("click", () => {
  wasmApi.prev_song();
  render(true);
});

document.getElementById("searchJumpBtn").addEventListener("click", () => {
  const q = searchInput.value.trim();
  if (!q || !wasmApi) return;
  const foundId = wasmApi.search_song(q);
  if (foundId !== -1) render(true);
});

searchInput.addEventListener("input", () => render(false));
audio.addEventListener("ended", () => { wasmApi.next_song(); render(true); });
audio.addEventListener("play", () => { playPauseBtn.textContent = "⏸ Pause"; disc.classList.add("spinning"); });
audio.addEventListener("pause", () => { playPauseBtn.textContent = "▶ Play"; disc.classList.remove("spinning"); });
audio.addEventListener("timeupdate", () => {
  if (!audio.duration) return;
  progressBar.value = (audio.currentTime / audio.duration) * 100;
  document.getElementById("currentTime").textContent = fmtTime(audio.currentTime);
  document.getElementById("durationTime").textContent = fmtTime(audio.duration);
});
progressBar.addEventListener("input", () => {
  if (audio.duration) audio.currentTime = (progressBar.value / 100) * audio.duration;
});
volumeBar.addEventListener("input", () => { audio.volume = Number(volumeBar.value); });
