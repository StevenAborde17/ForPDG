(function () {
  const loginMarker = "pdg-explicit-login";
  const config = window.SCRIM_VODS_CONFIG || {};
  const isConfigured =
    Boolean(config.supabaseUrl) &&
    Boolean(config.supabaseAnonKey) &&
    Boolean(window.supabase);
  const supabase = isConfigured
    ? window.supabase.createClient(config.supabaseUrl, config.supabaseAnonKey)
    : null;

  const currentDivision = document.body.dataset.division === "academy" ? "academy" : "main";
  const divisionLabel = currentDivision === "academy" ? "Academy" : "Main";
  const signOutButton = document.getElementById("sign-out-button");
  const roleBadge = document.getElementById("user-role-badge");
  const vodCount = document.getElementById("vod-count");
  const archiveStatus = document.getElementById("archive-status");
  const libraryNotice = document.getElementById("library-notice");
  const emptyState = document.getElementById("empty-state");
  const emptyTitle = document.getElementById("empty-title");
  const emptyDescription = document.getElementById("empty-description");
  const searchInput = document.getElementById("search-input");
  const vodList = document.getElementById("vod-list");

  let currentUser = null;
  let isAdmin = false;
  let vods = [];

  function showNotice(message, isError) {
    libraryNotice.textContent = message;
    libraryNotice.classList.toggle("notice-error", Boolean(isError));
    libraryNotice.hidden = false;
  }

  function hideNotice() {
    libraryNotice.hidden = true;
    libraryNotice.textContent = "";
    libraryNotice.classList.remove("notice-error");
  }

  function revealPage() {
    document.body.classList.remove("auth-pending");
  }

  const transition = document.getElementById("transition");
  if (transition) {
    window.requestAnimationFrame(() => transition.classList.remove("transition-visible"));
  }

  function redirectToSplash(reason) {
    window.location.replace(`/?${reason}=1`);
  }

  function formatDate(value) {
    if (!value) return null;
    const [year, month, day] = value.split("-");
    return `${month}/${day}/${year}`;
  }

  function makeTag(text) {
    const tag = document.createElement("span");
    tag.className = "vod-tag";
    tag.textContent = text;
    return tag;
  }

  async function updateVodTitle(vod, titleInput, saveButton, onSuccess) {
    const title = titleInput.value.trim();
    if (!title) {
      showNotice("VOD titles must contain at least one character.", true);
      titleInput.focus();
      return;
    }

    if (title.length > 100) {
      showNotice("VOD titles cannot exceed 100 characters.", true);
      titleInput.focus();
      return;
    }

    if (title === vod.title) {
      onSuccess();
      return;
    }

    saveButton.disabled = true;
    hideNotice();
    try {
      const { data, error } = await supabase
        .from("vods")
        .update({ title })
        .eq("id", vod.id)
        .eq("division", currentDivision)
        .select("id, title")
        .maybeSingle();

      if (error) {
        showNotice(`Could not update VOD title: ${error.message}`, true);
        return;
      }

      if (!data) {
        showNotice("This VOD title was not updated. It may have been removed or you may not have permission.", true);
        return;
      }

      vod.title = data.title;
      onSuccess();
      showNotice("VOD title updated.", false);
    } catch (error) {
      showNotice(`Could not update VOD title: ${error.message}`, true);
    } finally {
      saveButton.disabled = false;
    }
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
      emptyTitle.textContent = `No ${divisionLabel} VODs yet`;
      emptyDescription.textContent = `Saved ${divisionLabel} scrimmages will show up here.`;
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
      const titleArea = document.createElement("div");
      titleArea.className = "vod-title-area";
      const titleRow = document.createElement("div");
      titleRow.className = "vod-title-row";
      const title = document.createElement("h3");
      title.textContent = vod.title;
      titleRow.append(title);
      titleArea.append(titleRow);
      if (isAdmin) {
        const editTitleButton = document.createElement("button");
        editTitleButton.className = "edit-vod-title-button";
        editTitleButton.type = "button";
        editTitleButton.textContent = "Edit title";
        editTitleButton.setAttribute("aria-label", `Edit title: ${vod.title}`);
        titleRow.append(editTitleButton);

        const titleEditForm = document.createElement("form");
        titleEditForm.className = "vod-title-edit-form";
        titleEditForm.hidden = true;
        const titleInput = document.createElement("input");
        titleInput.type = "text";
        titleInput.value = vod.title;
        titleInput.maxLength = 100;
        titleInput.required = true;
        titleInput.setAttribute("aria-label", `New title for ${vod.title}`);
        const editActions = document.createElement("div");
        editActions.className = "vod-title-edit-actions";
        const saveTitleButton = document.createElement("button");
        saveTitleButton.className = "save-vod-title-button";
        saveTitleButton.type = "submit";
        saveTitleButton.textContent = "Save";
        const cancelEditButton = document.createElement("button");
        cancelEditButton.className = "cancel-vod-title-button";
        cancelEditButton.type = "button";
        cancelEditButton.textContent = "Cancel";
        editActions.append(saveTitleButton, cancelEditButton);
        titleEditForm.append(titleInput, editActions);
        titleArea.append(titleEditForm);

        const closeTitleEditor = () => {
          title.textContent = vod.title;
          iframe.title = `${vod.title} vs ${vod.opponent}`;
          title.hidden = false;
          editTitleButton.hidden = false;
          titleEditForm.hidden = true;
        };
        editTitleButton.addEventListener("click", () => {
          title.hidden = true;
          editTitleButton.hidden = true;
          titleEditForm.hidden = false;
          titleInput.value = vod.title;
          titleInput.focus();
          titleInput.select();
        });
        cancelEditButton.addEventListener("click", closeTitleEditor);
        titleEditForm.addEventListener("submit", async (event) => {
          event.preventDefault();
          await updateVodTitle(vod, titleInput, saveTitleButton, closeTitleEditor);
        });
      }
      const opponent = document.createElement("p");
      opponent.className = "vod-opponent";
      opponent.textContent = `vs ${vod.opponent}`;
      const tags = document.createElement("div");
      tags.className = "vod-tags";
      const date = formatDate(vod.match_date);
      if (date) tags.append(makeTag(date));
      if (vod.map_name) tags.append(makeTag(vod.map_name));

      content.append(titleArea, opponent, tags);
      if (vod.notes) {
        const notes = document.createElement("p");
        notes.className = "vod-notes";
        notes.textContent = vod.notes;
        content.append(notes);
      }

      if (isAdmin) {
        const actions = document.createElement("div");
        actions.className = "vod-card-actions";
        const removeButton = document.createElement("button");
        removeButton.className = "delete-vod-button";
        removeButton.type = "button";
        removeButton.textContent = "Remove VOD";
        removeButton.setAttribute("aria-label", `Remove VOD: ${vod.title}`);
        removeButton.addEventListener("click", () => removeVod(vod, removeButton));
        actions.append(removeButton);
        content.append(actions);
      }

      card.append(frame, content);
      vodList.append(card);
    });
  }

  async function loadVods() {
    hideNotice();
    archiveStatus.textContent = "LOADING";

    if (!isConfigured) {
      archiveStatus.textContent = "NOT CONNECTED";
      vodCount.textContent = "—";
      signOutButton.disabled = true;
      showNotice("Connect the Supabase project to access the VOD library.", true);
      revealPage();
      return;
    }

    try {
      const { data, error } = await supabase
        .from("vods")
        .select("id, title, opponent, match_date, map_name, youtube_video_id, notes, submitted_by")
        .eq("division", currentDivision)
        .order("match_date", { ascending: false, nullsFirst: false })
        .order("created_at", { ascending: false });

      if (error) {
        archiveStatus.textContent = "ERROR";
        showNotice(`Could not load ${divisionLabel} VODs: ${error.message}`, true);
        emptyState.hidden = true;
        return;
      }

      vods = data || [];
      archiveStatus.textContent = "ONLINE";
      renderVods();
    } catch (error) {
      archiveStatus.textContent = "ERROR";
      showNotice(`Could not load ${divisionLabel} VODs: ${error.message}`, true);
      emptyState.hidden = true;
    }
  }

  async function removeVod(vod, button) {
    if (!window.confirm(`Remove "${vod.title}" from the ${divisionLabel} library?`)) return;

    button.disabled = true;
    hideNotice();
    try {
      const { data, error } = await supabase
        .from("vods")
        .delete()
        .eq("id", vod.id)
        .select("id")
        .maybeSingle();

      if (error) {
        button.disabled = false;
        showNotice(`Could not remove this VOD: ${error.message}`, true);
        return;
      }

      if (!data) {
        button.disabled = false;
        showNotice(
          "This VOD was not removed. It may already be gone or you may not have permission.",
          true,
        );
        return;
      }

      await loadVods();
      showNotice("VOD removed from the library.", false);
    } catch (error) {
      button.disabled = false;
      showNotice(`Could not remove this VOD: ${error.message}`, true);
    }
  }

  async function initialize() {
    if (!isConfigured) {
      archiveStatus.textContent = "NOT CONNECTED";
      vodCount.textContent = "—";
      showNotice("Connect the Supabase project to access the VOD library.", true);
      revealPage();
      return;
    }

    try {
      if (sessionStorage.getItem(loginMarker) !== "1") {
        await supabase.auth.signOut({ scope: "local" });
        window.location.replace("/?login=1");
        return;
      }

      const { data, error } = await supabase.auth.getSession();
      if (error) {
        archiveStatus.textContent = "ERROR";
        showNotice(`Could not restore sign-in: ${error.message}`, true);
        revealPage();
        return;
      }
      if (!data.session) {
        redirectToSplash("login");
        return;
      }

      currentUser = data.session.user;
      const email = currentUser.email?.toLowerCase();
      if (!email) {
        redirectToSplash("pending");
        return;
      }

      const [adminResult, approvalResult] = await Promise.all([
        supabase.from("admin_emails").select("email").eq("email", email).maybeSingle(),
        supabase.from("authorized_submitters").select("email").eq("email", email).maybeSingle(),
      ]);

      if (adminResult.error || approvalResult.error) {
        archiveStatus.textContent = "ERROR";
        const accessError = adminResult.error || approvalResult.error;
        showNotice(`Could not verify access: ${accessError.message}`, true);
        revealPage();
        return;
      }

      isAdmin = Boolean(adminResult.data);
      if (!isAdmin && !approvalResult.data) {
        redirectToSplash("pending");
        return;
      }

      roleBadge.textContent = isAdmin ? "Admin" : "Archivist";
      roleBadge.hidden = false;
      signOutButton.hidden = false;

      if (!isAdmin) {
        const { data: assignments, error: assignmentError } = await supabase
          .from("archivist_divisions")
          .select("division")
          .eq("email", email);

        if (assignmentError) {
          document.querySelectorAll("[data-division-link]").forEach((link) => {
            link.hidden = true;
          });
          archiveStatus.textContent = "ERROR";
          showNotice(`Could not check your archive access: ${assignmentError.message}`, true);
          revealPage();
          return;
        }

        const allowedDivisions = new Set((assignments || []).map((assignment) => assignment.division));
        document.querySelectorAll("[data-division-link]").forEach((link) => {
          link.hidden = !allowedDivisions.has(link.dataset.divisionLink);
        });
        if (!allowedDivisions.has(currentDivision)) {
          archiveStatus.textContent = "RESTRICTED";
          vodCount.textContent = "—";
          emptyState.hidden = true;
          showNotice(
            `Your Archivist account is not assigned to view the ${divisionLabel} archive. Ask an admin for access.`,
            true,
          );
          revealPage();
          return;
        }
      }

      revealPage();
      await loadVods();
    } catch (error) {
      archiveStatus.textContent = "ERROR";
      showNotice(`Could not verify access: ${error.message}`, true);
      revealPage();
    }
  }

  signOutButton.addEventListener("click", async () => {
    try {
      sessionStorage.removeItem(loginMarker);
      const { error } = await supabase.auth.signOut();
      if (error) {
        showNotice(`Could not sign out: ${error.message}`, true);
        return;
      }
      window.location.replace("/");
    } catch (error) {
      showNotice(`Could not sign out: ${error.message}`, true);
    }
  });

  supabase?.auth.onAuthStateChange((_event, session) => {
    if (!session) {
      sessionStorage.removeItem(loginMarker);
      redirectToSplash("login");
    }
  });

  searchInput.addEventListener("input", renderVods);
  initialize();
})();
