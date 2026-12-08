(function () {
  const config = window.SCRIM_VODS_CONFIG || {};
  const isConfigured =
    Boolean(config.supabaseUrl) &&
    Boolean(config.supabaseAnonKey) &&
    Boolean(window.supabase);
  const supabase = isConfigured
    ? window.supabase.createClient(config.supabaseUrl, config.supabaseAnonKey)
    : null;

  const backendNotice = document.getElementById("backend-notice");
  const loginForm = document.getElementById("login-form");
  const loginEmail = document.getElementById("login-email");
  const signedInPanel = document.getElementById("signed-in-panel");
  const signedInEmail = document.getElementById("signed-in-email");
  const signOutButton = document.getElementById("sign-out-button");
  const authNotice = document.getElementById("auth-notice");
  const vodForm = document.getElementById("vod-form");
  const submitButton = document.getElementById("submit-button");
  const submitButtonLabel = submitButton.querySelector("span");
  const vodList = document.getElementById("vod-list");
  const vodCount = document.getElementById("vod-count");
  const archiveStatus = document.getElementById("archive-status");
  const libraryNotice = document.getElementById("library-notice");
  const emptyState = document.getElementById("empty-state");
  const emptyTitle = document.getElementById("empty-title");
  const emptyDescription = document.getElementById("empty-description");
  const searchInput = document.getElementById("search-input");

  let vods = [];
  let currentUser = null;
  let canSubmit = false;

  function showNotice(element, message, isError) {
    element.textContent = message;
    element.classList.toggle("notice-error", Boolean(isError));
    element.hidden = false;
  }

  function hideNotice(element) {
    element.hidden = true;
    element.textContent = "";
    element.classList.remove("notice-error");
  }

  function setSubmitEnabled(enabled) {
    submitButton.disabled = !enabled;
    vodForm.hidden = !enabled;
  }

  function extractYouTubeId(value) {
    let url;
    try {
      url = new URL(value.trim());
    } catch {
      return null;
    }

    const host = url.hostname.toLowerCase().replace(/^www\./, "");
    let videoId = null;

    if (host === "youtu.be") {
      videoId = url.pathname.split("/").filter(Boolean)[0];
    } else if (host === "youtube.com" || host === "m.youtube.com") {
      if (url.pathname === "/watch") {
        videoId = url.searchParams.get("v");
      } else {
        const parts = url.pathname.split("/").filter(Boolean);
        if (["shorts", "embed", "live"].includes(parts[0])) {
          videoId = parts[1];
        }
      }
    }

    return videoId && /^[A-Za-z0-9_-]{11}$/.test(videoId) ? videoId : null;
  }

  function formatDate(value) {
    if (!value) return null;
    const date = new Date(`${value}T00:00:00`);
    return new Intl.DateTimeFormat(undefined, {
      year: "numeric",
      month: "short",
      day: "numeric",
    }).format(date);
  }

  function makeTag(text) {
    const tag = document.createElement("span");
    tag.className = "vod-tag";
    tag.textContent = text;
    return tag;
  }

  function renderVods() {
    const searchTerm = searchInput.value.trim().toLowerCase();
    const visibleVods = vods.filter((vod) =>
      [vod.title, vod.opponent, vod.map_name, vod.notes]
        .filter(Boolean)
        .some((value) => value.toLowerCase().includes(searchTerm)),
    );

    vodList.replaceChildren();
    vodCount.textContent = String(vods.length);
    emptyState.hidden = visibleVods.length > 0;

    if (vods.length === 0) {
      emptyTitle.textContent = "No VODs yet";
      emptyDescription.textContent = "Saved scrimmages will show up here.";
      return;
    }

    if (visibleVods.length === 0) {
      emptyTitle.textContent = "No matches found";
      emptyDescription.textContent = "Try another search term.";
      return;
    }

    visibleVods.forEach((vod) => {
      const card = document.createElement("article");
      card.className = "vod-card";

      const frame = document.createElement("div");
      frame.className = "video-frame";
      const iframe = document.createElement("iframe");
      iframe.src = `https://www.youtube-nocookie.com/embed/${encodeURIComponent(vod.youtube_video_id)}`;
      iframe.title = `${vod.title} vs ${vod.opponent}`;
      iframe.loading = "lazy";
      iframe.referrerPolicy = "strict-origin-when-cross-origin";
      iframe.allow =
        "accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share";
      iframe.allowFullscreen = true;
      frame.append(iframe);

      const content = document.createElement("div");
      content.className = "vod-card-content";
      const title = document.createElement("h3");
      title.textContent = vod.title;
      const opponent = document.createElement("p");
      opponent.className = "vod-opponent";
      opponent.textContent = `vs ${vod.opponent}`;
      const tags = document.createElement("div");
      tags.className = "vod-tags";

      const date = formatDate(vod.match_date);
      if (date) tags.append(makeTag(date));
      if (vod.map_name) tags.append(makeTag(vod.map_name));

      content.append(title, opponent, tags);
      if (vod.notes) {
        const notes = document.createElement("p");
        notes.className = "vod-notes";
        notes.textContent = vod.notes;
        content.append(notes);
      }
      card.append(frame, content);
      vodList.append(card);
    });
  }

  async function loadVods() {
    if (!supabase) {
      archiveStatus.textContent = "NOT CONNECTED";
      vodCount.textContent = "—";
      backendNotice.hidden = false;
      emptyState.hidden = false;
      emptyTitle.textContent = "Backend setup needed";
      emptyDescription.textContent =
        "Add your Supabase project details to config.js to load the library.";
      return;
    }

    hideNotice(libraryNotice);
    archiveStatus.textContent = "LOADING";
    const { data, error } = await supabase
      .from("vods")
      .select("id, title, opponent, match_date, map_name, youtube_video_id, notes")
      .order("match_date", { ascending: false, nullsFirst: false })
      .order("created_at", { ascending: false });

    if (error) {
      archiveStatus.textContent = "ERROR";
      showNotice(libraryNotice, `Could not load VODs: ${error.message}`, true);
      emptyState.hidden = true;
      return;
    }

    vods = data || [];
    archiveStatus.textContent = "ONLINE";
    renderVods();
  }

  async function refreshSubmitPermission(user) {
    currentUser = user;
    canSubmit = false;
    signedInPanel.hidden = !user;
    loginForm.hidden = Boolean(user);
    setSubmitEnabled(false);
    hideNotice(authNotice);

    if (!user) return;

    signedInEmail.textContent = user.email || "Signed in";
    if (!user.email) {
      showNotice(authNotice, "This account has no email address and cannot submit VODs.", true);
      return;
    }

    const { data, error } = await supabase
      .from("authorized_submitters")
      .select("email")
      .eq("email", user.email.toLowerCase())
      .maybeSingle();

    if (error) {
      showNotice(authNotice, `Could not check team access: ${error.message}`, true);
      return;
    }

    canSubmit = Boolean(data);
    if (canSubmit) {
      setSubmitEnabled(true);
      showNotice(authNotice, "You’re approved to add VODs.", false);
    } else {
      showNotice(
        authNotice,
        "You can browse the library, but this email isn’t on the submitter list.",
        true,
      );
    }
  }

  if (!isConfigured) {
    backendNotice.hidden = false;
    archiveStatus.textContent = "NOT CONNECTED";
  } else {
    loadVods();
    supabase.auth
      .getSession()
      .then(({ data, error }) => {
        if (error) {
          showNotice(authNotice, `Could not restore sign-in: ${error.message}`, true);
          return;
        }
        return refreshSubmitPermission(data.session?.user || null);
      })
      .catch((error) => {
        showNotice(authNotice, `Could not restore sign-in: ${error.message}`, true);
      });

    supabase.auth.onAuthStateChange((_event, session) => {
      window.setTimeout(() => {
        refreshSubmitPermission(session?.user || null);
      }, 0);
    });
  }

  loginForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (!supabase) return;
    hideNotice(authNotice);
    const button = loginForm.querySelector("button");
    button.disabled = true;

    const { error } = await supabase.auth.signInWithOtp({
      email: loginEmail.value.trim().toLowerCase(),
      options: { emailRedirectTo: window.location.origin },
    });

    button.disabled = false;
    if (error) {
      showNotice(authNotice, `Could not send sign-in link: ${error.message}`, true);
      return;
    }

    showNotice(authNotice, "Check your email for a secure sign-in link.", false);
  });

  signOutButton.addEventListener("click", async () => {
    const { error } = await supabase.auth.signOut();
    if (error) showNotice(authNotice, `Could not sign out: ${error.message}`, true);
  });

  vodForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (!supabase || !currentUser || !canSubmit) return;
    hideNotice(authNotice);

    const formData = new FormData(vodForm);
    const videoId = extractYouTubeId(String(formData.get("youtubeUrl") || ""));
    if (!videoId) {
      showNotice(
        authNotice,
        "Enter a valid YouTube video link (youtube.com or youtu.be).",
        true,
      );
      return;
    }

    submitButton.disabled = true;
    submitButtonLabel.textContent = "Saving...";
    const { error } = await supabase.from("vods").insert({
      title: String(formData.get("title") || "").trim(),
      opponent: String(formData.get("opponent") || "").trim(),
      match_date: formData.get("matchDate") || null,
      map_name: String(formData.get("mapName") || "").trim() || null,
      youtube_video_id: videoId,
      notes: String(formData.get("notes") || "").trim() || null,
      submitted_by: currentUser.id,
    });

    submitButton.disabled = false;
    submitButtonLabel.textContent = "Save to library";
    if (error) {
      showNotice(authNotice, `Could not save this VOD: ${error.message}`, true);
      return;
    }

    vodForm.reset();
    showNotice(authNotice, "VOD saved to the shared library.", false);
    await loadVods();
  });

  searchInput.addEventListener("input", renderVods);
})();
