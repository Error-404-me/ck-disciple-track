const SUPABASE_URL = "YOUR_SUPABASE_URL";
const SUPABASE_ANON_KEY = "YOUR_SUPABASE_ANON_KEY";

const hasSupabaseCredentials =
  SUPABASE_URL !== "YOUR_SUPABASE_URL" &&
  SUPABASE_ANON_KEY !== "YOUR_SUPABASE_ANON_KEY";

const supabaseClient = hasSupabaseCredentials
  ? window.supabase.createClient(SUPABASE_URL, SUPABASE_ANON_KEY)
  : null;

const state = {
  session: null,
  route: window.location.hash.replace("#", "") || "dashboard",
  disciples: [],
  attendance: [],
  loading: false,
  authMode: "login",
  authLoading: false,
  message: null
};

const app = document.getElementById("app");

document.addEventListener("DOMContentLoaded", init);
window.addEventListener("hashchange", handleRouteChange);

async function init() {
  bindGlobalEvents();

  if (supabaseClient) {
    const { data, error } = await supabaseClient.auth.getSession();

    if (error) {
      setMessage("error", error.message);
    } else {
      state.session = data.session;
    }

    supabaseClient.auth.onAuthStateChange((_event, session) => {
      state.session = session;

      if (session) {
        hydrateProtectedData();
      } else {
        state.disciples = [];
        state.attendance = [];
      }

      renderApp();
    });
  } else {
    setMessage(
      "warning",
      "Add your Supabase project URL and anon key in app.js to enable authentication and database features."
    );
  }

  if (state.session) {
    await hydrateProtectedData();
  }

  renderApp();
}

function bindGlobalEvents() {
  document.body.addEventListener("click", handleBodyClick);
  document.body.addEventListener("submit", handleBodySubmit);
  document.body.addEventListener("change", handleBodyChange);
}

function handleRouteChange() {
  state.route = window.location.hash.replace("#", "") || "dashboard";
  renderApp();
}

function navigate(route) {
  if (state.route === route) {
    renderApp();
    return;
  }

  window.location.hash = route;
}

async function hydrateProtectedData() {
  state.loading = true;
  renderApp();

  await Promise.all([fetchDisciples(), fetchAttendance()]);

  state.loading = false;
  renderApp();
}

async function fetchDisciples() {
  if (!supabaseClient || !state.session) {
    return;
  }

  const { data, error } = await supabaseClient
    .from("disciples")
    .select("id, name, spiritual_status, last_check_in, created_at")
    .order("created_at", { ascending: false });

  if (error) {
    setMessage("error", `Unable to load disciples: ${error.message}`);
    return;
  }

  state.disciples = data || [];
}

async function fetchAttendance() {
  if (!supabaseClient || !state.session) {
    return;
  }

  const { data, error } = await supabaseClient
    .from("attendance")
    .select("id, disciple_name, meeting_date, attended, notes, created_at")
    .order("meeting_date", { ascending: false });

  if (error) {
    setMessage("error", `Unable to load attendance: ${error.message}`);
    return;
  }

  state.attendance = data || [];
}

function handleBodyClick(event) {
  const navTarget = event.target.closest("[data-route]");
  const authToggle = event.target.closest("[data-auth-mode]");
  const logoutButton = event.target.closest("[data-action='logout']");
  const refreshButton = event.target.closest("[data-action='refresh']");
  const dismissButton = event.target.closest("[data-action='dismiss-message']");

  if (navTarget) {
    navigate(navTarget.dataset.route);
  }

  if (authToggle) {
    state.authMode = authToggle.dataset.authMode;
    renderApp();
  }

  if (logoutButton) {
    logout();
  }

  if (refreshButton) {
    hydrateProtectedData();
  }

  if (dismissButton) {
    state.message = null;
    renderApp();
  }
}

async function handleBodySubmit(event) {
  const form = event.target;

  if (form.matches("[data-form='auth']")) {
    event.preventDefault();
    await submitAuth(form);
  }

  if (form.matches("[data-form='disciple']")) {
    event.preventDefault();
    await submitDisciple(form);
  }

  if (form.matches("[data-form='attendance']")) {
    event.preventDefault();
    await submitAttendance(form);
  }
}

async function handleBodyChange(event) {
  const attendanceToggle = event.target.closest("[data-attendance-toggle]");

  if (!attendanceToggle) {
    return;
  }

  await updateAttendanceStatus(
    attendanceToggle.dataset.id,
    attendanceToggle.checked
  );
}

async function submitAuth(form) {
  if (!supabaseClient) {
    setMessage(
      "warning",
      "Supabase credentials are missing. Add the project URL and anon key in app.js first."
    );
    renderApp();
    return;
  }

  const email = form.email.value.trim();
  const password = form.password.value.trim();

  if (!email || !password) {
    setMessage("warning", "Email and password are required.");
    renderApp();
    return;
  }

  state.authLoading = true;
  renderApp();

  let result;

  if (state.authMode === "signup") {
    result = await supabaseClient.auth.signUp({ email, password });
  } else {
    result = await supabaseClient.auth.signInWithPassword({ email, password });
  }

  state.authLoading = false;

  if (result.error) {
    setMessage("error", result.error.message);
    renderApp();
    return;
  }

  form.reset();
  setMessage(
    "success",
    state.authMode === "signup"
      ? "Account created. Check your email if your project requires confirmation."
      : "Welcome back. You're signed in."
  );

  if (result.data.session) {
    state.session = result.data.session;
    await hydrateProtectedData();
  } else {
    renderApp();
  }
}

async function logout() {
  if (!supabaseClient) {
    return;
  }

  const { error } = await supabaseClient.auth.signOut();

  if (error) {
    setMessage("error", error.message);
  } else {
    setMessage("success", "You have been signed out.");
    navigate("dashboard");
  }

  renderApp();
}

async function submitDisciple(form) {
  if (!guardAuthenticated()) {
    return;
  }

  const payload = {
    name: form.name.value.trim(),
    spiritual_status: form.spiritual_status.value,
    last_check_in: form.last_check_in.value
  };

  if (!payload.name || !payload.spiritual_status || !payload.last_check_in) {
    setMessage("warning", "Please fill in every disciple field.");
    renderApp();
    return;
  }

  const { error } = await supabaseClient.from("disciples").insert(payload);

  if (error) {
    setMessage("error", `Unable to save disciple: ${error.message}`);
    renderApp();
    return;
  }

  form.reset();
  setMessage("success", "Disciple added successfully.");
  await fetchDisciples();
  renderApp();
}

async function submitAttendance(form) {
  if (!guardAuthenticated()) {
    return;
  }

  const payload = {
    disciple_name: form.disciple_name.value.trim(),
    meeting_date: form.meeting_date.value,
    attended: form.attended.checked,
    notes: form.notes.value.trim()
  };

  if (!payload.disciple_name || !payload.meeting_date) {
    setMessage("warning", "Disciple name and meeting date are required.");
    renderApp();
    return;
  }

  const { error } = await supabaseClient.from("attendance").insert(payload);

  if (error) {
    setMessage("error", `Unable to save attendance: ${error.message}`);
    renderApp();
    return;
  }

  form.reset();
  form.attended.checked = true;
  setMessage("success", "Attendance recorded.");
  await fetchAttendance();
  renderApp();
}

async function updateAttendanceStatus(id, attended) {
  if (!guardAuthenticated()) {
    return;
  }

  const { error } = await supabaseClient
    .from("attendance")
    .update({ attended })
    .eq("id", id);

  if (error) {
    setMessage("error", `Unable to update attendance: ${error.message}`);
    renderApp();
    return;
  }

  state.attendance = state.attendance.map((entry) =>
    String(entry.id) === String(id) ? { ...entry, attended } : entry
  );

  setMessage("success", "Attendance status updated.");
  renderApp();
}

function guardAuthenticated() {
  if (!supabaseClient || !state.session) {
    setMessage("warning", "Please sign in to manage disciples and attendance.");
    renderApp();
    return false;
  }

  return true;
}

function setMessage(type, text) {
  state.message = { type, text };
}

function renderApp() {
  if (!state.session) {
    app.innerHTML = renderAuthScreen();
    return;
  }

  app.innerHTML = renderDashboardShell();
}

function renderAuthScreen() {
  const modeCopy = {
    login: {
      title: "Welcome Back",
      subtitle: "Sign in to manage disciples, check-ins, and weekly attendance."
    },
    signup: {
      title: "Create Your Team Workspace",
      subtitle: "Start building a disciple care dashboard for Covenant Keepers."
    }
  };

  const current = modeCopy[state.authMode];

  return `
    <main class="min-h-screen px-4 py-8 sm:px-6 lg:px-8">
      <div class="mx-auto grid min-h-[calc(100vh-4rem)] max-w-6xl gap-6 lg:grid-cols-[1.15fr_0.85fr]">
        <section class="glass-panel fade-in relative overflow-hidden rounded-3xl p-8 shadow-soft sm:p-10 lg:p-12">
          <div class="absolute inset-0 bg-[radial-gradient(circle_at_top_right,_rgba(96,165,250,0.18),_transparent_32%),radial-gradient(circle_at_bottom_left,_rgba(245,158,11,0.14),_transparent_28%)]"></div>
          <div class="relative">
            <span class="inline-flex items-center rounded-full border border-sky-400/30 bg-sky-400/10 px-3 py-1 text-xs font-semibold uppercase tracking-[0.25em] text-sky-200">Covenant Keepers</span>
            <h1 class="mt-6 max-w-xl text-4xl font-extrabold tracking-tight text-white sm:text-5xl">Disciple care, follow-up, and attendance in one focused workspace.</h1>
            <p class="mt-5 max-w-2xl text-base leading-7 text-slate-300 sm:text-lg">Built for ministry leaders who want a simple dashboard for spiritual growth tracking, weekly meeting follow-ups, and leadership visibility.</p>
            <div class="mt-10 grid gap-4 sm:grid-cols-3">
              <article class="rounded-2xl border border-white/10 bg-white/5 p-4">
                <p class="text-sm font-semibold text-white">Disciple Pipeline</p>
                <p class="mt-2 text-sm text-slate-300">Track growth from new believer to leader with current status and last check-in dates.</p>
              </article>
              <article class="rounded-2xl border border-white/10 bg-white/5 p-4">
                <p class="text-sm font-semibold text-white">Weekly Attendance</p>
                <p class="mt-2 text-sm text-slate-300">Record who joined each meeting and update attendance status quickly.</p>
              </article>
              <article class="rounded-2xl border border-white/10 bg-white/5 p-4">
                <p class="text-sm font-semibold text-white">Static Hosting Ready</p>
                <p class="mt-2 text-sm text-slate-300">Runs as a client-side SPA that works well on GitHub Pages or Render.</p>
              </article>
            </div>
          </div>
        </section>

        <section class="glass-panel slide-up flex items-center rounded-3xl p-6 shadow-soft sm:p-8">
          <div class="w-full">
            <div class="mb-6 flex items-center gap-2 rounded-full bg-slate-900/70 p-1">
              <button
                type="button"
                data-auth-mode="login"
                class="flex-1 rounded-full px-4 py-2 text-sm font-semibold transition ${state.authMode === "login" ? "bg-white text-slate-950" : "text-slate-300"}"
              >
                Login
              </button>
              <button
                type="button"
                data-auth-mode="signup"
                class="flex-1 rounded-full px-4 py-2 text-sm font-semibold transition ${state.authMode === "signup" ? "bg-white text-slate-950" : "text-slate-300"}"
              >
                Sign Up
              </button>
            </div>

            <h2 class="text-3xl font-bold text-white">${current.title}</h2>
            <p class="mt-2 text-sm leading-6 text-slate-300">${current.subtitle}</p>

            ${renderMessage()}

            <form data-form="auth" class="mt-6 space-y-4">
              <label class="block">
                <span class="mb-2 block text-sm font-medium text-slate-200">Email Address</span>
                <input
                  type="email"
                  name="email"
                  placeholder="leader@covenantkeepers.org"
                  class="w-full rounded-2xl border border-slate-700 bg-slate-950/70 px-4 py-3 text-sm text-white outline-none transition focus:border-sky-400 focus:ring-2 focus:ring-sky-400/20"
                  required
                >
              </label>
              <label class="block">
                <span class="mb-2 block text-sm font-medium text-slate-200">Password</span>
                <input
                  type="password"
                  name="password"
                  placeholder="Enter your password"
                  class="w-full rounded-2xl border border-slate-700 bg-slate-950/70 px-4 py-3 text-sm text-white outline-none transition focus:border-sky-400 focus:ring-2 focus:ring-sky-400/20"
                  required
                >
              </label>
              <button
                type="submit"
                class="w-full rounded-2xl bg-brand-500 px-4 py-3 text-sm font-bold text-white transition hover:bg-brand-600 disabled:cursor-not-allowed disabled:opacity-70"
                ${state.authLoading ? "disabled" : ""}
              >
                ${state.authLoading ? "Processing..." : state.authMode === "signup" ? "Create Account" : "Sign In"}
              </button>
            </form>

            <p class="mt-5 text-xs leading-5 text-slate-400">
              Required tables:
              <code class="rounded bg-slate-900 px-1.5 py-0.5 text-slate-200">disciples</code>
              and
              <code class="rounded bg-slate-900 px-1.5 py-0.5 text-slate-200">attendance</code>.
            </p>
          </div>
        </section>
      </div>
    </main>
  `;
}

function renderDashboardShell() {
  return `
    <div class="min-h-screen">
      <div class="mx-auto flex min-h-screen max-w-7xl flex-col px-4 py-4 sm:px-6 lg:flex-row lg:px-8">
        <aside class="glass-panel mb-4 w-full rounded-3xl p-5 shadow-soft lg:mb-0 lg:mr-6 lg:w-80 lg:p-6">
          <div class="flex items-center justify-between gap-3 lg:block">
            <div>
              <p class="text-xs font-semibold uppercase tracking-[0.3em] text-sky-200">Covenant Keepers</p>
              <h1 class="mt-2 text-2xl font-extrabold text-white">Disciple Monitor</h1>
              <p class="mt-2 text-sm leading-6 text-slate-300">A focused ministry dashboard for spiritual growth and weekly follow-up.</p>
            </div>
          </div>

          <nav class="mt-6 space-y-2">
            ${renderNavLink("dashboard", "Dashboard", "Overview and snapshot metrics")}
            ${renderNavLink("disciples", "Disciples", "Profiles, status, and check-ins")}
            ${renderNavLink("attendance", "Attendance", "Weekly meeting records")}
          </nav>

          <div class="mt-8 rounded-2xl border border-white/10 bg-white/5 p-4">
            <p class="text-sm font-semibold text-white">Signed in as</p>
            <p class="mt-2 break-all text-sm text-slate-300">${state.session.user.email || "Authenticated user"}</p>
            <div class="mt-4 flex gap-2">
              <button data-action="refresh" class="rounded-xl border border-slate-600 px-3 py-2 text-xs font-semibold text-slate-200 transition hover:border-slate-400 hover:text-white">Refresh Data</button>
              <button data-action="logout" class="rounded-xl bg-rose-500/90 px-3 py-2 text-xs font-semibold text-white transition hover:bg-rose-500">Logout</button>
            </div>
          </div>
        </aside>

        <main class="flex-1">
          ${renderMessage()}
          ${renderRouteContent()}
        </main>
      </div>
    </div>
  `;
}

function renderNavLink(route, label, description) {
  const isActive = state.route === route;

  return `
    <button
      type="button"
      data-route="${route}"
      class="nav-link ${isActive ? "active" : ""} w-full rounded-2xl border border-white/10 px-4 py-3 text-left transition hover:border-slate-500 hover:bg-white/5"
    >
      <span class="block text-sm font-semibold">${label}</span>
      <span class="mt-1 block text-xs text-slate-400">${description}</span>
    </button>
  `;
}

function renderRouteContent() {
  if (state.loading) {
    return `
      <section class="glass-panel rounded-3xl p-8 text-center shadow-soft">
        <p class="text-lg font-semibold text-white">Loading ministry data...</p>
        <p class="mt-2 text-sm text-slate-400">Fetching disciples and attendance records from Supabase.</p>
      </section>
    `;
  }

  if (state.route === "disciples") {
    return renderDisciplesPage();
  }

  if (state.route === "attendance") {
    return renderAttendancePage();
  }

  return renderDashboardPage();
}

function renderDashboardPage() {
  const totalDisciples = state.disciples.length;
  const leaders = state.disciples.filter(
    (disciple) => disciple.spiritual_status === "Leader"
  ).length;
  const attendedCount = state.attendance.filter((entry) => entry.attended).length;
  const latestCheckIn = state.disciples[0]?.last_check_in
    ? formatDate(state.disciples[0].last_check_in)
    : "No check-ins yet";

  return `
    <section class="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
      ${renderMetricCard("Total Disciples", String(totalDisciples), "People actively tracked")}
      ${renderMetricCard("Leaders", String(leaders), "Disciples serving and guiding others")}
      ${renderMetricCard("Attendance Logged", String(attendedCount), "Marked present in recent meetings")}
      ${renderMetricCard("Latest Check-in", latestCheckIn, "Most recent recorded follow-up")}
    </section>

    <section class="mt-4 grid gap-4 xl:grid-cols-[1.15fr_0.85fr]">
      <article class="glass-panel rounded-3xl p-6 shadow-soft">
        <div class="flex items-center justify-between gap-3">
          <div>
            <h2 class="text-xl font-bold text-white">Recent Disciples</h2>
            <p class="mt-1 text-sm text-slate-400">A quick view of the most recent people added to the dashboard.</p>
          </div>
          <button data-route="disciples" class="rounded-xl border border-slate-600 px-3 py-2 text-xs font-semibold text-slate-200 transition hover:border-slate-400 hover:text-white">Open Disciples</button>
        </div>
        <div class="mt-5 space-y-3">
          ${state.disciples.length ? state.disciples.slice(0, 5).map(renderDiscipleSummaryCard).join("") : `
            <div class="rounded-2xl border border-dashed border-slate-700 bg-slate-900/40 p-5 text-sm text-slate-400">
              No disciples found yet. Add your first disciple from the Disciples page.
            </div>
          `}
        </div>
      </article>

      <article class="glass-panel rounded-3xl p-6 shadow-soft">
        <h2 class="text-xl font-bold text-white">Ministry Rhythm</h2>
        <p class="mt-1 text-sm text-slate-400">Use the attendance tracker to keep a clear weekly record.</p>
        <div class="mt-5 space-y-4">
          <div class="rounded-2xl border border-white/10 bg-white/5 p-4">
            <p class="text-sm font-semibold text-white">This week’s focus</p>
            <p class="mt-2 text-sm leading-6 text-slate-300">Record weekly gatherings, review missed meetings, and schedule follow-ups using the latest check-in dates.</p>
          </div>
          <div class="rounded-2xl border border-white/10 bg-white/5 p-4">
            <p class="text-sm font-semibold text-white">Suggested Supabase schema</p>
            <pre class="mt-3 overflow-x-auto rounded-xl bg-slate-950/80 p-4 text-xs leading-6 text-slate-300"><code>disciples(id, name, spiritual_status, last_check_in, created_at)
attendance(id, disciple_name, meeting_date, attended, notes, created_at)</code></pre>
          </div>
        </div>
      </article>
    </section>
  `;
}

function renderDisciplesPage() {
  return `
    <section class="grid gap-4 xl:grid-cols-[0.9fr_1.1fr]">
      <article class="glass-panel rounded-3xl p-6 shadow-soft">
        <h2 class="text-xl font-bold text-white">Add Disciple</h2>
        <p class="mt-1 text-sm text-slate-400">Keep each profile current with spiritual status and the latest check-in date.</p>
        <form data-form="disciple" class="mt-5 space-y-4">
          <label class="block">
            <span class="mb-2 block text-sm font-medium text-slate-200">Full Name</span>
            <input type="text" name="name" placeholder="Maria Santos" class="w-full rounded-2xl border border-slate-700 bg-slate-950/70 px-4 py-3 text-sm text-white outline-none transition focus:border-sky-400 focus:ring-2 focus:ring-sky-400/20" required>
          </label>
          <label class="block">
            <span class="mb-2 block text-sm font-medium text-slate-200">Spiritual Status</span>
            <select name="spiritual_status" class="w-full rounded-2xl border border-slate-700 bg-slate-950/70 px-4 py-3 text-sm text-white outline-none transition focus:border-sky-400 focus:ring-2 focus:ring-sky-400/20" required>
              <option value="">Select status</option>
              <option value="New Believer">New Believer</option>
              <option value="Growing Disciple">Growing Disciple</option>
              <option value="Leader">Leader</option>
            </select>
          </label>
          <label class="block">
            <span class="mb-2 block text-sm font-medium text-slate-200">Last Check-in</span>
            <input type="date" name="last_check_in" class="w-full rounded-2xl border border-slate-700 bg-slate-950/70 px-4 py-3 text-sm text-white outline-none transition focus:border-sky-400 focus:ring-2 focus:ring-sky-400/20" required>
          </label>
          <button type="submit" class="w-full rounded-2xl bg-brand-500 px-4 py-3 text-sm font-bold text-white transition hover:bg-brand-600">Save Disciple</button>
        </form>
      </article>

      <article class="glass-panel rounded-3xl p-6 shadow-soft">
        <div class="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 class="text-xl font-bold text-white">Disciple List</h2>
            <p class="mt-1 text-sm text-slate-400">Monitor spiritual status and most recent care touchpoint.</p>
          </div>
          <span class="inline-flex w-fit rounded-full border border-sky-400/30 bg-sky-400/10 px-3 py-1 text-xs font-semibold uppercase tracking-[0.2em] text-sky-200">${state.disciples.length} tracked</span>
        </div>
        <div class="table-wrap mt-5">
          <table class="min-w-full border-separate border-spacing-y-2">
            <thead>
              <tr class="text-left text-xs uppercase tracking-[0.2em] text-slate-400">
                <th class="px-4 py-2 font-medium">Name</th>
                <th class="px-4 py-2 font-medium">Status</th>
                <th class="px-4 py-2 font-medium">Last Check-in</th>
              </tr>
            </thead>
            <tbody>
              ${state.disciples.length ? state.disciples.map(renderDiscipleRow).join("") : `
                <tr>
                  <td colspan="3" class="rounded-2xl border border-dashed border-slate-700 bg-slate-900/40 px-4 py-6 text-center text-sm text-slate-400">
                    No disciples added yet.
                  </td>
                </tr>
              `}
            </tbody>
          </table>
        </div>
      </article>
    </section>
  `;
}

function renderAttendancePage() {
  return `
    <section class="grid gap-4 xl:grid-cols-[0.9fr_1.1fr]">
      <article class="glass-panel rounded-3xl p-6 shadow-soft">
        <h2 class="text-xl font-bold text-white">Record Attendance</h2>
        <p class="mt-1 text-sm text-slate-400">Log weekly meeting participation and save brief notes for follow-up.</p>
        <form data-form="attendance" class="mt-5 space-y-4">
          <label class="block">
            <span class="mb-2 block text-sm font-medium text-slate-200">Disciple Name</span>
            <input list="disciple-options" type="text" name="disciple_name" placeholder="Choose or type a name" class="w-full rounded-2xl border border-slate-700 bg-slate-950/70 px-4 py-3 text-sm text-white outline-none transition focus:border-sky-400 focus:ring-2 focus:ring-sky-400/20" required>
            <datalist id="disciple-options">
              ${state.disciples.map((disciple) => `<option value="${escapeHtml(disciple.name)}"></option>`).join("")}
            </datalist>
          </label>
          <label class="block">
            <span class="mb-2 block text-sm font-medium text-slate-200">Meeting Date</span>
            <input type="date" name="meeting_date" class="w-full rounded-2xl border border-slate-700 bg-slate-950/70 px-4 py-3 text-sm text-white outline-none transition focus:border-sky-400 focus:ring-2 focus:ring-sky-400/20" required>
          </label>
          <label class="flex items-center gap-3 rounded-2xl border border-white/10 bg-white/5 px-4 py-3">
            <input type="checkbox" name="attended" class="h-4 w-4 rounded border-slate-600 bg-slate-900 text-brand-500 focus:ring-brand-500" checked>
            <span class="text-sm text-slate-200">Marked as attended</span>
          </label>
          <label class="block">
            <span class="mb-2 block text-sm font-medium text-slate-200">Notes</span>
            <textarea name="notes" rows="4" placeholder="Shared prayer requests, next follow-up, or meeting notes" class="w-full rounded-2xl border border-slate-700 bg-slate-950/70 px-4 py-3 text-sm text-white outline-none transition focus:border-sky-400 focus:ring-2 focus:ring-sky-400/20"></textarea>
          </label>
          <button type="submit" class="w-full rounded-2xl bg-brand-500 px-4 py-3 text-sm font-bold text-white transition hover:bg-brand-600">Save Attendance</button>
        </form>
      </article>

      <article class="glass-panel rounded-3xl p-6 shadow-soft">
        <div class="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 class="text-xl font-bold text-white">Attendance Log</h2>
            <p class="mt-1 text-sm text-slate-400">Update attendance status instantly without leaving the page.</p>
          </div>
          <span class="inline-flex w-fit rounded-full border border-amber-400/30 bg-amber-400/10 px-3 py-1 text-xs font-semibold uppercase tracking-[0.2em] text-amber-200">${state.attendance.length} entries</span>
        </div>
        <div class="mt-5 space-y-3">
          ${state.attendance.length ? state.attendance.map(renderAttendanceCard).join("") : `
            <div class="rounded-2xl border border-dashed border-slate-700 bg-slate-900/40 p-5 text-sm text-slate-400">
              No attendance records yet. Start by logging this week’s meeting.
            </div>
          `}
        </div>
      </article>
    </section>
  `;
}

function renderMetricCard(title, value, subtitle) {
  return `
    <article class="glass-panel rounded-3xl p-5 shadow-soft">
      <p class="text-sm font-medium text-slate-400">${title}</p>
      <p class="mt-3 text-3xl font-extrabold text-white">${value}</p>
      <p class="mt-2 text-sm text-slate-400">${subtitle}</p>
    </article>
  `;
}

function renderDiscipleSummaryCard(disciple) {
  return `
    <div class="rounded-2xl border border-white/10 bg-white/5 p-4">
      <div class="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p class="text-sm font-semibold text-white">${escapeHtml(disciple.name)}</p>
          <p class="mt-1 text-xs text-slate-400">Last check-in: ${formatDate(disciple.last_check_in)}</p>
        </div>
        ${renderStatusPill(disciple.spiritual_status)}
      </div>
    </div>
  `;
}

function renderDiscipleRow(disciple) {
  return `
    <tr class="rounded-2xl bg-white/5">
      <td class="rounded-l-2xl px-4 py-4 text-sm font-semibold text-white">${escapeHtml(disciple.name)}</td>
      <td class="px-4 py-4 text-sm text-slate-200">${renderStatusPill(disciple.spiritual_status)}</td>
      <td class="rounded-r-2xl px-4 py-4 text-sm text-slate-300">${formatDate(disciple.last_check_in)}</td>
    </tr>
  `;
}

function renderAttendanceCard(entry) {
  return `
    <article class="rounded-2xl border border-white/10 bg-white/5 p-4">
      <div class="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <div class="flex flex-wrap items-center gap-3">
            <p class="text-sm font-semibold text-white">${escapeHtml(entry.disciple_name)}</p>
            <span class="rounded-full px-2.5 py-1 text-xs font-semibold ${entry.attended ? "bg-emerald-400/10 text-emerald-200" : "bg-rose-400/10 text-rose-200"}">
              ${entry.attended ? "Present" : "Absent"}
            </span>
          </div>
          <p class="mt-2 text-xs uppercase tracking-[0.18em] text-slate-400">${formatDate(entry.meeting_date)}</p>
          <p class="mt-2 text-sm leading-6 text-slate-300">${entry.notes ? escapeHtml(entry.notes) : "No notes added."}</p>
        </div>
        <label class="inline-flex cursor-pointer items-center gap-3 rounded-2xl border border-slate-700 bg-slate-950/60 px-4 py-3 text-sm text-slate-200">
          <input
            type="checkbox"
            data-attendance-toggle
            data-id="${entry.id}"
            class="h-4 w-4 rounded border-slate-600 bg-slate-900 text-brand-500 focus:ring-brand-500"
            ${entry.attended ? "checked" : ""}
          >
          Mark present
        </label>
      </div>
    </article>
  `;
}

function renderStatusPill(status) {
  const statusClassMap = {
    "New Believer": "status-new-believer",
    "Growing Disciple": "status-growing-disciple",
    Leader: "status-leader"
  };

  const className = statusClassMap[status] || "status-default";

  return `<span class="status-pill ${className}">${escapeHtml(status || "Unassigned")}</span>`;
}

function renderMessage() {
  if (!state.message) {
    return "";
  }

  const styleMap = {
    success: "border-emerald-400/30 bg-emerald-400/10 text-emerald-100",
    error: "border-rose-400/30 bg-rose-400/10 text-rose-100",
    warning: "border-amber-400/30 bg-amber-400/10 text-amber-100"
  };

  const tone = styleMap[state.message.type] || styleMap.warning;

  return `
    <div class="mb-4 flex items-start justify-between gap-3 rounded-2xl border px-4 py-3 text-sm ${tone}">
      <p class="leading-6">${escapeHtml(state.message.text)}</p>
      <button data-action="dismiss-message" class="rounded-full border border-white/15 px-2 py-1 text-xs font-semibold text-current transition hover:bg-white/10">Dismiss</button>
    </div>
  `;
}

function formatDate(value) {
  if (!value) {
    return "Not set";
  }

  return new Date(`${value}T00:00:00`).toLocaleDateString(undefined, {
    year: "numeric",
    month: "short",
    day: "numeric"
  });
}

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}
