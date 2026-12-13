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

  const transition = document.getElementById("transition");
  const dashboardNotice = document.getElementById("dashboard-notice");
  const signOutButton = document.getElementById("sign-out-button");
  const roleBadge = document.getElementById("user-role-badge");
  const vodForm = document.getElementById("vod-form");
  const submitButton = document.getElementById("submit-button");
  const submitButtonLabel = submitButton.querySelector("span");
  const divisionSelect = document.getElementById("division");
  const adminPanel = document.getElementById("admin-panel");
  const adminApprovalForm = document.getElementById("admin-approval-form");
  const approveEmail = document.getElementById("approve-email");
  const approveButton = document.getElementById("approve-button");
  const adminNotice = document.getElementById("admin-notice");
  const pendingList = document.getElementById("pending-list");
  const pendingCount = document.getElementById("pending-count");
  const pendingEmpty = document.getElementById("pending-empty");
  const approvedList = document.getElementById("approved-list");
  const approvedCount = document.getElementById("approved-count");
  const approvedEmpty = document.getElementById("approved-empty");
  const archivistAccessForm = document.getElementById("archivist-access-form");
  const archivistAccount = document.getElementById("archivist-account");
  const mainDivisionAccess = document.getElementById("main-division-access");
  const academyDivisionAccess = document.getElementById("academy-division-access");
  const saveArchivistAccessButton = document.getElementById("save-archivist-access-button");
  const archivistAccessEmpty = document.getElementById("archivist-access-empty");
  const archivistAccessNotice = document.getElementById("archivist-access-notice");

  const noticeTimers = new WeakMap();
  const successNoticeDuration = 5000;
  let currentUser = null;
  let isAdmin = false;
  let hasAccess = false;

  if (transition) {
    window.requestAnimationFrame(() => transition.classList.remove("transition-visible"));
  }

  function showNotice(element, message, isError, autoHideMs = 0) {
    clearNoticeTimer(element);
    element.textContent = message;
    element.classList.toggle("notice-error", Boolean(isError));
    element.hidden = false;
    if (!isError && autoHideMs > 0) {
      noticeTimers.set(element, window.setTimeout(() => hideNotice(element), autoHideMs));
    }
  }

  function clearNoticeTimer(element) {
    const timer = noticeTimers.get(element);
    if (timer !== undefined) window.clearTimeout(timer);
    noticeTimers.delete(element);
  }

  function hideNotice(element) {
    clearNoticeTimer(element);
    element.hidden = true;
    element.textContent = "";
    element.classList.remove("notice-error");
  }

  function revealPage() {
    document.body.classList.remove("auth-pending");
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
        .select("opponent")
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
      const opponentOptions = document.getElementById("opponent-options");
      if (!opponentOptions) return "Opponent suggestion list is missing.";

      opponentOptions.replaceChildren(
        ...opponents.map((value) => {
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
      const [accountsResult, adminsResult, divisionsResult, registrationsResult] = await Promise.all([
        supabase.from("authorized_submitters").select("email").order("email", { ascending: true }),
        supabase.from("admin_emails").select("email"),
        supabase.from("archivist_divisions").select("email, division"),
        supabase
          .from("registered_accounts")
          .select("user_id, email, registered_at, email_confirmed_at, approval_status")
          .eq("approval_status", "pending")
          .order("registered_at", { ascending: false }),
      ]);
      const error =
        accountsResult.error || adminsResult.error || divisionsResult.error || registrationsResult.error;
      if (error) {
        showNotice(adminNotice, `Could not load team access and registrations: ${error.message}`, true);
        return;
      }

      approvedList.replaceChildren();
      const accounts = accountsResult.data || [];
      const adminEmails = new Set((adminsResult.data || []).map((account) => account.email.toLowerCase()));
      const approvedEmails = new Set([
        ...accounts.map((account) => account.email.toLowerCase()),
        ...adminEmails,
      ]);
      const pendingByEmail = new Map();
      (registrationsResult.data || []).forEach((account) => {
        const email = account.email.toLowerCase();
        if (account.approval_status === "pending" && !approvedEmails.has(email) && !pendingByEmail.has(email)) {
          pendingByEmail.set(email, account);
        }
      });
      const pendingAccounts = [...pendingByEmail.values()];
      pendingList.replaceChildren();
      pendingCount.textContent = String(pendingAccounts.length);
      pendingEmpty.hidden = pendingAccounts.length > 0;
      pendingAccounts.forEach((account) => {
        const item = document.createElement("li");
        item.className = "approved-row";
        const accountInfo = document.createElement("div");
        accountInfo.className = "approved-account-info";
        const email = document.createElement("span");
        email.className = "approved-email";
        email.textContent = account.email;
        const status = document.createElement("span");
        status.className = "pending-account-status";
        status.textContent = account.email_confirmed_at
          ? "Email confirmed"
          : "Awaiting email confirmation";
        accountInfo.append(email, status);
        const approveButton = document.createElement("button");
        approveButton.className = "approve-pending-button";
        approveButton.type = "button";
        approveButton.textContent = "Approve";
        approveButton.setAttribute("aria-label", `Approve ${account.email}`);
        approveButton.addEventListener("click", () => approveMember(account.email, approveButton));
        const rejectButton = document.createElement("button");
        rejectButton.className = "reject-pending-button";
        rejectButton.type = "button";
        rejectButton.textContent = "Reject";
        rejectButton.setAttribute("aria-label", `Reject registration for ${account.email}`);
        rejectButton.addEventListener("click", () =>
          rejectRegistration(account.user_id, account.email, rejectButton),
        );
        const actions = document.createElement("div");
        actions.className = "pending-actions";
        actions.append(approveButton, rejectButton);
        item.append(accountInfo, actions);
        pendingList.append(item);
      });

      const divisionsByEmail = new Map();
      (divisionsResult.data || []).forEach((assignment) => {
        const email = assignment.email.toLowerCase();
        if (!divisionsByEmail.has(email)) divisionsByEmail.set(email, []);
        divisionsByEmail.get(email).push(assignment.division);
      });
      approvedCount.textContent = String(accounts.length);
      approvedEmpty.hidden = accounts.length > 0;

      accounts.forEach((account) => {
        const item = document.createElement("li");
        item.className = "approved-row";
        const accountInfo = document.createElement("div");
        accountInfo.className = "approved-account-info";
        const email = document.createElement("span");
        email.className = "approved-email";
        email.textContent = account.email;
        const accountEmail = account.email.toLowerCase();
        const isAdminAccount = adminEmails.has(accountEmail);
        const assignedDivisions = divisionsByEmail.get(accountEmail) || [];
        const role = document.createElement("span");
        role.className = "approved-account-role";
        role.textContent = isAdminAccount
          ? "Admin"
          : `Archivist · ${assignedDivisions.length ? assignedDivisions.map((division) => division === "main" ? "Main" : "Academy").join(", ") : "No archives assigned"}`;
        accountInfo.append(email, role);
        const removeButton = document.createElement("button");
        removeButton.className = "remove-approved-button";
        removeButton.type = "button";
        removeButton.textContent = isAdminAccount ? "Admin" : "Revoke";
        removeButton.disabled = isAdminAccount;
        removeButton.setAttribute(
          "aria-label",
          isAdminAccount ? `${account.email} is an admin account` : `Revoke access for ${account.email}`,
        );
        if (!isAdminAccount) {
          removeButton.addEventListener("click", () => revokeApproval(account.email, removeButton));
        }
        item.append(accountInfo, removeButton);
        approvedList.append(item);
      });

      const previousSelection = archivistAccount.value;
      const archivists = accounts.filter((account) => !adminEmails.has(account.email.toLowerCase()));
      const placeholder = document.createElement("option");
      placeholder.value = "";
      placeholder.textContent = "Select an approved archivist";
      archivistAccount.replaceChildren(placeholder);
      archivists.forEach((account) => {
        const option = document.createElement("option");
        option.value = account.email;
        option.textContent = account.email;
        archivistAccount.append(option);
      });
      archivistAccount.disabled = archivists.length === 0;
      saveArchivistAccessButton.disabled = archivists.length === 0;
      archivistAccessEmpty.hidden = archivists.length > 0;
      archivistAccount.value = archivists.some((account) => account.email === previousSelection)
        ? previousSelection
        : archivists[0]?.email || "";
      await loadArchivistAssignments();
    } catch (error) {
      showNotice(adminNotice, `Could not load team roles: ${error.message}`, true);
    }
  }

  async function loadArchivistAssignments() {
    mainDivisionAccess.checked = false;
    academyDivisionAccess.checked = false;
    if (!archivistAccount.value) return;

    try {
      const { data, error } = await supabase
        .from("archivist_divisions")
        .select("division")
        .eq("email", archivistAccount.value);

      if (error) {
        showNotice(archivistAccessNotice, `Could not load archive access: ${error.message}`, true);
        return;
      }

      const assignedDivisions = new Set((data || []).map((assignment) => assignment.division));
      mainDivisionAccess.checked = assignedDivisions.has("main");
      academyDivisionAccess.checked = assignedDivisions.has("academy");
      hideNotice(archivistAccessNotice);
    } catch (error) {
      showNotice(archivistAccessNotice, `Could not load archive access: ${error.message}`, true);
    }
  }

  function configureDivisionLinks(assignedDivisions) {
    document.querySelectorAll("[data-division-link]").forEach((link) => {
      link.hidden = !isAdmin && !assignedDivisions.has(link.dataset.divisionLink);
    });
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

      showNotice(adminNotice, `Access revoked for ${email}.`, false, successNoticeDuration);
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

      roleBadge.textContent = isAdmin ? "Admin" : "Archivist";
      roleBadge.hidden = false;
      signOutButton.hidden = false;
      vodForm.hidden = false;
      let assignedDivisions = new Set(["main", "academy"]);
      if (!isAdmin) {
        const { data: assignments, error: assignmentError } = await supabase
          .from("archivist_divisions")
          .select("division")
          .eq("email", email);

        if (assignmentError) {
          configureDivisionLinks(new Set());
          showNotice(dashboardNotice, `Could not load your archive access: ${assignmentError.message}`, true);
          revealPage();
          return;
        }
        assignedDivisions = new Set((assignments || []).map((assignment) => assignment.division));
      }
      configureDivisionLinks(assignedDivisions);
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

  archivistAccount.addEventListener("change", loadArchivistAssignments);

  archivistAccessForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (!supabase || !currentUser || !isAdmin) return;

    const email = archivistAccount.value;
    if (!email) {
      showNotice(archivistAccessNotice, "Select an approved archivist.", true);
      return;
    }

    const selectedDivisions = [];
    if (mainDivisionAccess.checked) selectedDivisions.push("main");
    if (academyDivisionAccess.checked) selectedDivisions.push("academy");

    saveArchivistAccessButton.disabled = true;
    hideNotice(archivistAccessNotice);
    try {
      const { error } = await supabase.rpc("set_archivist_divisions", {
        target_email: email,
        selected_divisions: selectedDivisions,
      });

      if (error) {
        showNotice(archivistAccessNotice, `Could not update archive access: ${error.message}`, true);
        return;
      }

      const archiveLabel = selectedDivisions.length
        ? selectedDivisions.map((division) => division === "main" ? "Main" : "Academy").join(", ")
        : "no archives";
      await loadApprovedAccounts();
      archivistAccessForm.reset();
      showNotice(
        archivistAccessNotice,
        `${email} can view: ${archiveLabel}.`,
        false,
        successNoticeDuration,
      );
    } catch (error) {
      showNotice(archivistAccessNotice, `Could not update archive access: ${error.message}`, true);
    } finally {
      saveArchivistAccessButton.disabled = archivistAccount.disabled;
    }
  });

  adminApprovalForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (!supabase || !currentUser || !isAdmin) return;

    const email = approveEmail.value.trim().toLowerCase();
    const approved = await approveMember(email, approveButton);
    if (approved) adminApprovalForm.reset();
  });

  async function approveMember(email, button) {
    if (!supabase || !currentUser || !isAdmin) return false;
    button.disabled = true;
    hideNotice(adminNotice);
    try {
      const { error } = await supabase
        .from("authorized_submitters")
        .upsert({ email }, { onConflict: "email", ignoreDuplicates: true });

      if (error) {
        showNotice(adminNotice, `Could not approve ${email}: ${error.message}`, true);
        return false;
      }

      showNotice(
        adminNotice,
        `${email} is approved to access the VOD libraries.`,
        false,
        successNoticeDuration,
      );
      await loadApprovedAccounts();
      return true;
    } catch (error) {
      showNotice(adminNotice, `Could not approve ${email}: ${error.message}`, true);
      return false;
    } finally {
      button.disabled = false;
    }
  }

  async function rejectRegistration(userId, email, button) {
    if (!supabase || !currentUser || !isAdmin) return;
    button.disabled = true;
    hideNotice(adminNotice);
    try {
      const { error } = await supabase.rpc("reject_registered_account", {
        target_user_id: userId,
      });

      if (error) {
        showNotice(adminNotice, `Could not reject ${email}: ${error.message}`, true);
        return;
      }

      showNotice(
        adminNotice,
        `${email} was declined. Their account remains, but they cannot access the hub.`,
        false,
        successNoticeDuration,
      );
      await loadApprovedAccounts();
    } catch (error) {
      showNotice(adminNotice, `Could not reject ${email}: ${error.message}`, true);
    } finally {
      button.disabled = false;
    }
  }

  initialize().then(async () => {
    if (supabase && hasAccess) {
      const error = await loadFieldSuggestions(divisionSelect.value);
      if (error) {
        showNotice(dashboardNotice, `Could not load saved opponent and map suggestions: ${error}`, true);
      }
    }
  });
})();
