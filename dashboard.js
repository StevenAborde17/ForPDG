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

  const accessCheck = document.getElementById("access-check");
  const transition = document.getElementById("transition");
  const dashboardNotice = document.getElementById("dashboard-notice");
  const signOutButton = document.getElementById("sign-out-button");
  const vodForm = document.getElementById("vod-form");
  const submitButton = document.getElementById("submit-button");
  const submitButtonLabel = submitButton.querySelector("span");
  const divisionSelect = document.getElementById("division");
  const adminPanel = document.getElementById("admin-panel");
  const adminApprovalForm = document.getElementById("admin-approval-form");
  const approveEmail = document.getElementById("approve-email");
  const approveButton = document.getElementById("approve-button");
  const adminNotice = document.getElementById("admin-notice");
  const approvedList = document.getElementById("approved-list");
  const approvedCount = document.getElementById("approved-count");
  const approvedEmpty = document.getElementById("approved-empty");

  let currentUser = null;
  let isAdmin = false;
  let hasAccess = false;

  if (transition) {
    window.requestAnimationFrame(() => transition.classList.remove("transition-visible"));
  }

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

  function revealPage() {
    document.body.classList.remove("auth-pending");
    accessCheck.hidden = true;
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
        if (["shorts", "embed", "live"].includes(parts[0])) videoId = parts[1];
      }
    }
    return videoId && /^[A-Za-z0-9_-]{11}$/.test(videoId) ? videoId : null;
  }

  function parseMatchDate(value) {
    if (!value) return { date: null, error: null };
    const match = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(value);
    if (!match) {
      return { date: null, error: "Enter the date as MM/DD/YYYY." };
    }

    const month = Number(match[1]);
    const day = Number(match[2]);
    const year = Number(match[3]);
    const date = new Date(Date.UTC(year, month - 1, day));
    if (year < 100) date.setUTCFullYear(year);
    if (
      year < 1 ||
      date.getUTCFullYear() !== year ||
      date.getUTCMonth() !== month - 1 ||
      date.getUTCDate() !== day
    ) {
      return { date: null, error: "Enter a valid calendar date." };
    }

    return { date: `${match[3]}-${match[1]}-${match[2]}`, error: null };
  }

  async function loadFieldSuggestions(division) {
    try {
      const { data, error } = await supabase
        .from("vods")
        .select("opponent, map_name")
        .eq("division", division);

      if (error) return error.message;

      const uniqueValues = (values) => {
        const seen = new Set();
        return values.filter((value) => {
          const normalized = value.trim().toLocaleLowerCase();
          if (!normalized || seen.has(normalized)) return false;
          seen.add(normalized);
          return true;
        });
      };
      const opponents = uniqueValues((data || []).map((vod) => vod.opponent || ""));
      const maps = uniqueValues((data || []).map((vod) => vod.map_name || ""));
      const opponentOptions = document.getElementById("opponent-options");
      const mapOptions = document.getElementById("map-options");

      opponentOptions.replaceChildren(
        ...opponents.map((value) => {
          const option = document.createElement("option");
          option.value = value;
          return option;
        }),
      );
      mapOptions.replaceChildren(
        ...maps.map((value) => {
          const option = document.createElement("option");
          option.value = value;
          return option;
        }),
      );
      return null;
    } catch (error) {
      return error.message;
    }
  }

  async function loadApprovedAccounts() {
    try {
      const { data, error } = await supabase
        .from("authorized_submitters")
        .select("email")
        .order("email", { ascending: true });

      if (error) {
        showNotice(adminNotice, `Could not load approved accounts: ${error.message}`, true);
        return;
      }

      approvedList.replaceChildren();
      const accounts = data || [];
      approvedCount.textContent = String(accounts.length);
      approvedEmpty.hidden = accounts.length > 0;

      accounts.forEach((account) => {
        const item = document.createElement("li");
        item.className = "approved-row";
        const email = document.createElement("span");
        email.className = "approved-email";
        email.textContent = account.email;
        const removeButton = document.createElement("button");
        const isCurrentAdmin = account.email === currentUser.email.toLowerCase();
        removeButton.className = "remove-approved-button";
        removeButton.type = "button";
        removeButton.textContent = isCurrentAdmin ? "Admin" : "Revoke";
        removeButton.disabled = isCurrentAdmin;
        removeButton.setAttribute(
          "aria-label",
          isCurrentAdmin ? `${account.email} is the current admin` : `Revoke access for ${account.email}`,
        );
        if (!isCurrentAdmin) {
          removeButton.addEventListener("click", () => revokeApproval(account.email, removeButton));
        }
        item.append(email, removeButton);
        approvedList.append(item);
      });
    } catch (error) {
      showNotice(adminNotice, `Could not load approved accounts: ${error.message}`, true);
    }
  }

  async function revokeApproval(email, button) {
    button.disabled = true;
    hideNotice(adminNotice);
    try {
      const { error } = await supabase
        .from("authorized_submitters")
        .delete()
        .eq("email", email);

      if (error) {
        showNotice(adminNotice, `Could not revoke ${email}: ${error.message}`, true);
        return;
      }

      showNotice(adminNotice, `Access revoked for ${email}.`, false);
      await loadApprovedAccounts();
    } catch (error) {
      showNotice(adminNotice, `Could not revoke ${email}: ${error.message}`, true);
    } finally {
      button.disabled = false;
    }
  }

  async function initialize() {
    if (!isConfigured) {
      showNotice(dashboardNotice, "Connect the Supabase project to use the VOD hub.", true);
      signOutButton.disabled = true;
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
        showNotice(dashboardNotice, `Could not restore sign-in: ${error.message}`, true);
        revealPage();
        return;
      }
      if (!data.session) {
        window.location.replace("/?login=1");
        return;
      }

      currentUser = data.session.user;
      const email = currentUser.email?.toLowerCase();
      if (!email) {
        window.location.replace("/?pending=1");
        return;
      }

      const [adminResult, approvalResult] = await Promise.all([
        supabase.from("admin_emails").select("email").eq("email", email).maybeSingle(),
        supabase.from("authorized_submitters").select("email").eq("email", email).maybeSingle(),
      ]);
      if (adminResult.error || approvalResult.error) {
        const accessError = adminResult.error || approvalResult.error;
        showNotice(dashboardNotice, `Could not verify access: ${accessError.message}`, true);
        revealPage();
        return;
      }

      isAdmin = Boolean(adminResult.data);
      hasAccess = isAdmin || Boolean(approvalResult.data);
      if (!hasAccess) {
        window.location.replace("/?pending=1");
        return;
      }

      signOutButton.hidden = false;
      vodForm.hidden = false;
      if (isAdmin) {
        adminPanel.hidden = false;
        await loadApprovedAccounts();
      }
      revealPage();
    } catch (error) {
      showNotice(dashboardNotice, `Could not verify access: ${error.message}`, true);
      revealPage();
    }
  }

  signOutButton.addEventListener("click", async () => {
    try {
      sessionStorage.removeItem(loginMarker);
      const { error } = await supabase.auth.signOut();
      if (error) {
        showNotice(dashboardNotice, `Could not sign out: ${error.message}`, true);
        return;
      }
      window.location.replace("/");
    } catch (error) {
      showNotice(dashboardNotice, `Could not sign out: ${error.message}`, true);
    }
  });

  supabase?.auth.onAuthStateChange((_event, session) => {
    if (!session) {
      sessionStorage.removeItem(loginMarker);
      window.location.replace("/?login=1");
    }
  });

  vodForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (!supabase || !currentUser || !hasAccess) return;
    hideNotice(dashboardNotice);

    const formData = new FormData(vodForm);
    const division = String(formData.get("division") || "");
    if (!["main", "academy"].includes(division)) {
      showNotice(dashboardNotice, "Choose Main or Academy for this VOD.", true);
      return;
    }

    const youtubeVideoId = extractYouTubeId(String(formData.get("youtubeUrl") || ""));
    if (!youtubeVideoId) {
      showNotice(dashboardNotice, "Enter a valid YouTube video link.", true);
      return;
    }

    const parsedDate = parseMatchDate(String(formData.get("matchDate") || "").trim());
    if (parsedDate.error) {
      showNotice(dashboardNotice, parsedDate.error, true);
      return;
    }

    submitButton.disabled = true;
    submitButtonLabel.textContent = "Saving...";
    try {
      const { error } = await supabase.from("vods").insert({
        title: String(formData.get("title") || "").trim(),
        opponent: String(formData.get("opponent") || "").trim(),
        match_date: parsedDate.date,
        map_name: String(formData.get("mapName") || "").trim() || null,
        youtube_video_id: youtubeVideoId,
        notes: String(formData.get("notes") || "").trim() || null,
        submitted_by: currentUser.id,
        division,
      });

      if (error) {
        showNotice(dashboardNotice, `Could not save this VOD: ${error.message}`, true);
        return;
      }

      const savedDivision = division === "academy" ? "Academy" : "Main";
      vodForm.reset();
      divisionSelect.value = division;
      const suggestionError = await loadFieldSuggestions(division);
      showNotice(
        dashboardNotice,
        suggestionError
          ? `${savedDivision} VOD saved, but suggestions could not be refreshed: ${suggestionError}`
          : `${savedDivision} VOD saved. Open its page to view it.`,
        Boolean(suggestionError),
      );
    } catch (error) {
      showNotice(dashboardNotice, `Could not save this VOD: ${error.message}`, true);
    } finally {
      submitButton.disabled = false;
      submitButtonLabel.textContent = "Save to library";
    }
  });

  divisionSelect.addEventListener("change", async () => {
    const error = await loadFieldSuggestions(divisionSelect.value);
    if (error) {
      showNotice(dashboardNotice, `Could not load saved opponent and map suggestions: ${error}`, true);
    }
  });

  adminApprovalForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (!supabase || !currentUser || !isAdmin) return;

    const email = approveEmail.value.trim().toLowerCase();
    approveButton.disabled = true;
    hideNotice(adminNotice);
    try {
      const { error } = await supabase
        .from("authorized_submitters")
        .upsert({ email }, { onConflict: "email", ignoreDuplicates: true });

      if (error) {
        showNotice(adminNotice, `Could not approve ${email}: ${error.message}`, true);
        return;
      }

      adminApprovalForm.reset();
      showNotice(adminNotice, `${email} is approved to access the VOD libraries.`, false);
      await loadApprovedAccounts();
    } catch (error) {
      showNotice(adminNotice, `Could not approve ${email}: ${error.message}`, true);
    } finally {
      approveButton.disabled = false;
    }
  });

  initialize().then(async () => {
    if (supabase && hasAccess) {
      const error = await loadFieldSuggestions(divisionSelect.value);
      if (error) {
        showNotice(dashboardNotice, `Could not load saved opponent and map suggestions: ${error}`, true);
      }
    }
  });
})();
