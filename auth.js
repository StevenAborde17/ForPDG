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

  const modal = document.getElementById("auth-modal");
  const closeButton = document.getElementById("close-auth");
  const loginForm = document.getElementById("login-form");
  const registerForm = document.getElementById("register-form");
  const loginButton = document.getElementById("login-button");
  const registerButton = document.getElementById("register-button");
  const title = document.getElementById("auth-title");
  const description = document.getElementById("auth-description");
  const modeLabel = document.getElementById("auth-mode-label");
  const notice = document.getElementById("auth-notice");
  const switchPrompt = document.getElementById("auth-switch-prompt");
  const switchButton = document.getElementById("auth-switch-button");
  const configNotice = document.getElementById("splash-config-notice");
  let mode = "login";
  let lastFocusedElement = null;

  function showNotice(message, isError) {
    notice.textContent = message;
    notice.classList.toggle("notice-error", Boolean(isError));
    notice.hidden = false;
  }

  function hideNotice() {
    notice.hidden = true;
    notice.textContent = "";
    notice.classList.remove("notice-error");
  }

  function setMode(nextMode) {
    mode = nextMode;
    const registering = mode === "register";
    loginForm.hidden = registering;
    registerForm.hidden = !registering;
    modeLabel.textContent = registering ? "REQUEST TEAM ACCESS" : "MEMBER ACCESS";
    title.textContent = registering ? "Join the room." : "Welcome back.";
    description.textContent = registering
      ? "Create your account. A team admin must approve it before you can enter."
      : "Sign in to continue to the team VOD library.";
    switchPrompt.textContent = registering ? "Already have an account?" : "New to the room?";
    switchButton.textContent = registering ? "Sign in" : "Request access";
    hideNotice();
  }

  function openModal(nextMode) {
    lastFocusedElement = document.activeElement;
    setMode(nextMode || "login");
    modal.hidden = false;
    document.body.classList.add("modal-open");
    const firstInput = modal.querySelector("input");
    if (firstInput) firstInput.focus();
  }

  function closeModal() {
    modal.hidden = true;
    document.body.classList.remove("modal-open");
    if (lastFocusedElement && typeof lastFocusedElement.focus === "function") {
      lastFocusedElement.focus();
    }
  }

  async function checkApproval(user) {
    if (!user || !user.email) {
      return { approved: false, error: new Error("This account has no email address.") };
    }

    const { data, error } = await supabase
      .from("authorized_submitters")
      .select("email")
      .eq("email", user.email.toLowerCase())
      .maybeSingle();

    if (error) return { approved: false, error };
    return { approved: Boolean(data), error: null };
  }

  async function continueIfApproved(user) {
    const result = await checkApproval(user);
    if (result.error) {
      showNotice(`Could not check admin approval: ${result.error.message}`, true);
      return false;
    }
    if (!result.approved) {
      showNotice(
        "Your account is registered, but a team admin must approve your email before you can enter the library.",
        false,
      );
      return false;
    }
    sessionStorage.setItem(loginMarker, "1");
    const transition = document.getElementById("transition");
    if (transition) {
      transition.classList.add("transition-visible");
      const delay = window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 1000;
      await new Promise((resolve) => window.setTimeout(resolve, delay));
    }
    window.location.assign("/mainpage");
    return true;
  }

  document.querySelectorAll("[data-open-auth]").forEach((button) => {
    button.addEventListener("click", () => openModal(button.dataset.openAuth));
  });

  closeButton.addEventListener("click", closeModal);
  modal.addEventListener("click", (event) => {
    if (event.target === modal) closeModal();
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape" && !modal.hidden) closeModal();
  });
  switchButton.addEventListener("click", () => {
    setMode(mode === "login" ? "register" : "login");
  });

  loginForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (!supabase) return;
    hideNotice();
    loginButton.disabled = true;

    const formData = new FormData(loginForm);
    try {
      const { data, error } = await supabase.auth.signInWithPassword({
        email: String(formData.get("email") || "").trim().toLowerCase(),
        password: String(formData.get("password") || ""),
      });

      if (error) {
        showNotice(`Could not sign in: ${error.message}`, true);
        return;
      }
      await continueIfApproved(data.user);
    } catch (error) {
      showNotice(`Could not sign in: ${error.message}`, true);
    } finally {
      loginButton.disabled = false;
    }
  });

  registerForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (!supabase) return;
    hideNotice();
    const formData = new FormData(registerForm);
    const email = String(formData.get("email") || "").trim().toLowerCase();
    const password = String(formData.get("password") || "");
    const confirmPassword = String(formData.get("confirmPassword") || "");

    if (password !== confirmPassword) {
      showNotice("The passwords don’t match. Please check them and try again.", true);
      return;
    }

    if (!config.siteUrl) {
      showNotice("The public site URL is not configured. Contact the site admin.", true);
      return;
    }

    registerButton.disabled = true;
    try {
      const { data, error } = await supabase.auth.signUp({
        email,
        password,
        options: { emailRedirectTo: config.siteUrl },
      });

      if (error) {
        showNotice(`Could not create account: ${error.message}`, true);
        return;
      }

      if (data.session && data.user) {
        await continueIfApproved(data.user);
        return;
      }

      setMode("login");
      showNotice(
        "Registration started. Check your email to confirm the account, then wait for a team admin to approve it before signing in.",
        false,
      );
    } catch (error) {
      showNotice(`Could not create account: ${error.message}`, true);
    } finally {
      registerButton.disabled = false;
    }
  });

  const query = new URLSearchParams(window.location.search);
  if (query.has("pending")) {
    openModal("login");
    showNotice(
      "Your account is waiting for admin approval. Once approved, sign in here to enter the library.",
      false,
    );
  } else if (query.has("login")) {
    openModal("login");
    showNotice("Sign in with an approved account to open this VOD library.", false);
  }

  if (!isConfigured) {
    configNotice.textContent =
      "The Supabase project is not configured yet. Contact the site admin.";
    configNotice.hidden = false;
    document.querySelectorAll("[data-open-auth]").forEach((button) => {
      button.disabled = true;
    });
  } else {
    sessionStorage.removeItem(loginMarker);
    supabase.auth
      .getSession()
      .then(async ({ data, error }) => {
        if (error) {
          showNotice(`Could not restore sign-in: ${error.message}`, true);
          return;
        }
        if (data.session) {
          const { error: signOutError } = await supabase.auth.signOut({ scope: "local" });
          if (signOutError) {
            showNotice(`Could not clear the previous sign-in: ${signOutError.message}`, true);
            return;
          }
          openModal("login");
          showNotice("Please sign in with your email and password to continue.", false);
        }
      })
      .catch((error) => {
        showNotice(`Could not restore sign-in: ${error.message}`, true);
      });
  }
})();
