import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, render, screen, fireEvent, waitFor, within } from "@testing-library/react";
import App, { hopFor, MODE_LINES } from "./App.jsx";
import { setJsonView } from "./components/JsonPane.jsx";

const FLOW = {
  title: "How an AI assistant reaches Test Air's member benefits",
  intro: "intro text",
  source: "sequenceDiagram\n    autonumber\n    participant A as Agent\\nx\n    participant B as Door\\ny\n    A->>B: first message\n    B-->>A: second message\n    A->>B: third message",
  payloads: ["a: 1", null, "b: 2"],
  details: { A: "agent detail", B: "door detail" },
  hops: [{ n: 1, title: "Discover", first: 0, last: 1, say: "say one" }, { n: 2, title: "Call", first: 2, last: 2, say: "say two" }],
};

afterEach(() => { cleanup(); sessionStorage.clear(); vi.restoreAllMocks(); for (const k of Object.keys(holds)) delete holds[k]; chatBody = { mode: "mock", reply: "", ok: true, plan: { action: "none" } }; chatStatus = 200; });
const holds = {};
let chatBody = { mode: "mock", reply: "Jumping to step 2 — the lab's own walkthrough text for that hop is on the track above the diagram.", ok: true, plan: { action: "none" } };
let chatStatus = 200;
const mockFetch = (flow = FLOW) => vi.spyOn(globalThis, "fetch").mockImplementation(async (url, opts = {}) => {
  const u = String(url);
  const ws = (opts.headers || {})["x-workspace"] || "none";
  if (u.endsWith("/api/flow")) return { ok: true, json: async () => flow };
  if (u.endsWith("/api/info")) return { ok: true, json: async () => ({ mode: "mock", simulated: true, hosted: false, source: "mock", realAvailable: false }) };
  if (u.endsWith("/api/mode")) return { ok: false, status: 409, json: async () => ({ error: "conflict", message: "Real is not available: this app has a mock mode only." }) };
  if (u.endsWith("/api/hold")) return { ok: true, json: async () => ({ workspace: ws, decision: holds[ws] || null }) };
  if (u.endsWith("/api/hold/decision")) { holds[ws] = JSON.parse(opts.body).decision; return { ok: true, json: async () => ({ workspace: ws, decision: holds[ws] }) }; }
  if (u.endsWith("/api/reset")) { delete holds[ws]; return { ok: true, json: async () => ({ reset: "ok", workspace: ws }) }; }
  if (u.endsWith("/api/chat")) return { ok: chatStatus < 400, status: chatStatus, json: async () => chatBody };
  return { ok: true, json: async () => ({}) };
});

describe("hopFor", () => {
  it("maps a step to its hop and is null when the walkthrough is off", () => {
    expect(hopFor(FLOW.hops, -1)).toBeNull();
    expect(hopFor(FLOW.hops, 1).n).toBe(1);
    expect(hopFor(FLOW.hops, 2).n).toBe(2);
    expect(hopFor(FLOW.hops, 9)).toBeNull();
  });
});

describe("App", () => {
  it("opens on the MOCK modal with the lab's line and the mock mode, with the story title; the old banner is gone", async () => {
    mockFetch();
    render(<App />);
    expect(await screen.findByText(/reaches Test Air/)).toBeTruthy();
    expect(screen.getByTestId("mode-modal")).toHaveAttribute("data-mode", "mock");
    expect(screen.getByTestId("mode-modal").textContent).toMatch(/MOCK/);
    expect(screen.getByTestId("mode-modal").textContent).toMatch(/Every host, token and approval here is a teaching value\. Nothing talks to a real tenant, and this page makes no call to one\./);
    expect(screen.getByTestId("mode-modal").textContent).not.toMatch(/Hosted simulation/);
    expect(screen.getByTestId("mode-mock")).toHaveAttribute("aria-pressed", "true");
    expect(screen.queryByTestId("sim-banner")).toBeNull();
    expect(document.querySelector("main .banner")).toBeNull();
  });

  it("Got it closes the modal and a re-render in the same session does not show it again (Mock only: no switch to REAL)", async () => {
    mockFetch();
    const { unmount } = render(<App />);
    await screen.findByText(/reaches Test Air/);
    fireEvent.click(screen.getByTestId("mode-modal-ok"));
    expect(screen.queryByTestId("mode-modal")).toBeNull();
    unmount();
    render(<App />);
    await screen.findByText(/reaches Test Air/);
    expect(screen.queryByTestId("mode-modal")).toBeNull();
  });

  it("the modal is there while the story loads and when it cannot load (loading and error states), and one dismissal covers all three", async () => {
    vi.spyOn(globalThis, "fetch").mockImplementation(() => new Promise(() => {}));
    render(<App />);
    expect(screen.getByText("Loading…")).toBeTruthy();
    expect(screen.getByTestId("mode-modal")).toHaveAttribute("data-mode", "mock");
    cleanup();
    vi.restoreAllMocks();
    vi.spyOn(globalThis, "fetch").mockResolvedValue({ ok: false, status: 500, json: async () => ({}) });
    render(<App />);
    expect((await screen.findByRole("alert")).textContent).toMatch(/Could not load/);
    expect(screen.getByTestId("mode-modal")).toHaveAttribute("data-mode", "mock");
  });

  it("the modal stays mounted (the same element) from loading to loaded, so a click is never lost", async () => {
    mockFetch();
    render(<App />);
    const before = screen.getByTestId("mode-modal");
    await screen.findByText(/reaches Test Air/);
    expect(screen.getByTestId("mode-modal")).toBe(before);
  });

  it("the shell bar holds the brand, the Mock badge, the view nav and the TopMenu; the title opens <main> and there is no banner", async () => {
    mockFetch();
    const { container } = render(<App />);
    await screen.findByText(/reaches Test Air/);
    const bar = container.querySelector("header.shell-bar");
    expect(bar.querySelector(".shell-brand").textContent).toMatch(/Personal Agent Demo/);
    expect(within(bar).getByTestId("mode-badge").textContent).toMatch(/Mock/);
    expect(within(bar).getByRole("button", { name: "12 steps" })).toHaveAttribute("aria-current", "page");
    expect(bar.querySelector(".shell-right")).not.toBeNull();
    expect(within(bar).getByTestId("mode-seg")).toBeTruthy();
    expect(within(bar).getByRole("button", { name: "Try a held request" })).toBeTruthy();
    const main = container.querySelector("main");
    // Rule 31 (sweep §5): the chat is the lab's front door — the first thing in main, before the title.
    expect(main.firstElementChild.dataset.testid).toBe("chat-panel");
    expect(main.querySelector("h1")).not.toBeNull();
    expect(screen.queryByTestId("sim-banner")).toBeNull();
    expect(main.querySelector("h1").textContent).toMatch(/reaches Test Air/);
  });

  it("a #hop-2 link opens that hop", async () => {
    window.location.hash = "#hop-2";
    mockFetch();
    render(<App />);
    await waitFor(() => expect(screen.getByTestId("track-now").textContent).toMatch(/say two/));
    window.location.hash = "";
  });

  it("the hosted build's modal says hosted simulation (still MOCK), and the line keeps the no-real-tenant fact", async () => {
    mockFetch({ ...FLOW, hosted: true });
    render(<App />);
    await screen.findByText(/reaches Test Air/);
    expect(screen.getByTestId("mode-modal")).toHaveAttribute("data-mode", "mock");
    expect(screen.getByTestId("mode-modal").textContent).toMatch(/Hosted simulation\. Every host, token and approval here is a teaching value\. Nothing talks to a real tenant/);
    expect(MODE_LINES(true).mock).toMatch(/^Hosted simulation\. /);
    expect(MODE_LINES(false).mock).not.toMatch(/Hosted/);
  });

  it("picking a hop on the talk track jumps to it and shows what to say", async () => {
    mockFetch();
    render(<App />);
    await screen.findByText(/reaches Test Air/);
    fireEvent.click(screen.getByRole("button", { name: /Call/ }));
    await waitFor(() => expect(screen.getByTestId("track-now").textContent).toMatch(/say two/));
  });

  it("presenter mode keeps working with the modal closed; the arrow keys walk the hops; Reset returns to the list", async () => {
    const spy = mockFetch();
    render(<App />);
    await screen.findByText(/reaches Test Air/);
    fireEvent.click(screen.getByTestId("mode-modal-ok"));
    fireEvent.click(screen.getByTestId("presenter"));
    expect(screen.queryByTestId("sim-banner")).toBeNull();
    expect(screen.queryByText("intro text")).toBeNull();
    act(() => { fireEvent.keyDown(window, { key: "ArrowRight" }); });
    await waitFor(() => expect(screen.getByTestId("track-now").textContent).toMatch(/say one/));
    act(() => { fireEvent.keyDown(window, { key: "ArrowRight" }); fireEvent.keyDown(window, { key: "ArrowRight" }); });
    await waitFor(() => expect(screen.getByTestId("track-now").textContent).toMatch(/say two/));
    fireEvent.click(screen.getByTestId("reset"));
    await waitFor(() => expect(screen.queryByTestId("track-now")).toBeNull());
    expect(spy.mock.calls.some(([u, o]) => String(u).endsWith("/api/reset") && o?.method === "POST")).toBe(true);
  });

  it("a held request opens a modal; Approve releases one action, Decline keeps it blocked", async () => {
    mockFetch();
    render(<App />);
    await screen.findByText(/reaches Test Air/);
    fireEvent.click(screen.getByTestId("mode-modal-ok")); // the mode modal is a dialog too: close it first
    fireEvent.click(screen.getByRole("button", { name: "Try a held request" }));
    expect(screen.getByRole("dialog").textContent).toMatch(/Approval required/);
    expect(screen.getByRole("dialog").textContent).toMatch(/Simulated approval/);
    fireEvent.click(screen.getByRole("button", { name: "Approve" }));
    expect((await screen.findByTestId("approval-result")).textContent).toMatch(/single-use approval receipt/);
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(screen.queryByRole("dialog")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Try a held request" }));
    fireEvent.click(screen.getByRole("button", { name: "Decline" }));
    expect((await screen.findByTestId("approval-result")).textContent).toMatch(/stays blocked/);
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("the modal traps Tab, keeps page keys out, restores focus, and Esc does not leave presenter mode", async () => {
    mockFetch();
    render(<App />);
    await screen.findByText(/reaches Test Air/);
    fireEvent.click(screen.getByTestId("mode-modal-ok")); // the mode modal is a dialog too: close it first
    fireEvent.click(screen.getByTestId("presenter"));
    const opener = screen.getByRole("button", { name: "Try a held request" });
    opener.focus();
    fireEvent.click(opener);
    const approve = screen.getByRole("button", { name: "Approve" });
    const decline = screen.getByRole("button", { name: "Decline" });
    expect(document.activeElement).toBe(approve);
    decline.focus();
    fireEvent.keyDown(decline, { key: "Tab" });
    expect(document.activeElement).toBe(approve);
    fireEvent.keyDown(approve, { key: "Tab", shiftKey: true });
    expect(document.activeElement).toBe(decline);
    fireEvent.keyDown(window, { key: "ArrowRight" });
    expect(screen.queryByTestId("track-now")).toBeNull();
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.getByTestId("presenter")).toBeTruthy();
    expect(document.activeElement).toBe(opener);
  });

  it("the approval modal is a FloatingDialog: modal, a title bar drag handle, and Escape closes it", async () => {
    mockFetch();
    render(<App />);
    await screen.findByText(/reaches Test Air/);
    fireEvent.click(screen.getByTestId("mode-modal-ok")); // the mode modal is a dialog too: close it first
    fireEvent.click(screen.getByRole("button", { name: "Try a held request" }));
    const dialog = screen.getByRole("dialog", { name: "Approval required" });
    expect(dialog).toHaveClass("fd-panel");
    expect(dialog).toHaveAttribute("aria-modal", "true");
    expect(within(dialog).getByTestId("fd-titlebar")).toBeInTheDocument();
    fireEvent.keyDown(document.activeElement, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("the decision is kept per workspace: reopening shows it, and Reset clears it", async () => {
    mockFetch();
    render(<App />);
    await screen.findByText(/reaches Test Air/);
    fireEvent.click(screen.getByTestId("mode-modal-ok")); // the mode modal is a dialog too: close it first
    fireEvent.click(screen.getByRole("button", { name: "Try a held request" }));
    fireEvent.click(screen.getByRole("button", { name: "Approve" }));
    await screen.findByTestId("approval-result");
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    fireEvent.click(screen.getByRole("button", { name: "Try a held request" }));
    expect((await screen.findByTestId("approval-result")).textContent).toMatch(/single-use approval receipt/);
    fireEvent.click(screen.getByRole("button", { name: "Close" }));
    fireEvent.click(screen.getByTestId("reset"));
    await waitFor(() => expect(Object.keys(holds).length).toBe(0));
    fireEvent.click(screen.getByRole("button", { name: "Try a held request" }));
    expect(screen.getByRole("dialog").textContent).toMatch(/Approval required/);
  });

  it("a #hop-N change on the same page opens that hop", async () => {
    mockFetch();
    render(<App />);
    await screen.findByText(/reaches Test Air/);
    act(() => { window.location.hash = "#hop-2"; window.dispatchEvent(new HashChangeEvent("hashchange")); });
    await waitFor(() => expect(screen.getByTestId("track-now").textContent).toMatch(/say two/));
    window.location.hash = "";
  });

  it("says so when the story cannot be loaded", async () => {
    vi.spyOn(globalThis, "fetch").mockResolvedValue({ ok: false, status: 500, json: async () => ({}) });
    render(<App />);
    expect((await screen.findByRole("alert")).textContent).toMatch(/Could not load/);
  });
});

describe("pattern view", () => {
  beforeEach(() => setJsonView("form"));
  it("shows the Pattern tab, walks a step and Reset clears it", async () => {
    const pattern = { title: "P", intro: "pattern intro", nodes: [{ id: "a", label: "A", kind: "actor", x: 0, y: 0 }, { id: "b", label: "B", kind: "actor", x: 200, y: 0 }], steps: [{ from: "a", to: "b", label: "go", say: "say go", payload: '{"aud":"x"}' }], paths: [{ id: "privilege", label: "Agent Privilege" }, { id: "ig", label: "Agent Gateway (IG)" }] };
    vi.spyOn(globalThis, "fetch").mockImplementation(async (url) => ({ ok: true, json: async () => (String(url).includes("/api/pattern") ? pattern : String(url).endsWith("/api/flow") ? FLOW : { reset: "ok" }) }));
    render(<App />);
    fireEvent.click(await screen.findByRole("button", { name: "Pattern" }));
    expect(screen.getByText("pattern intro")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Agent Gateway (IG)" }));
    await waitFor(() => expect(globalThis.fetch).toHaveBeenCalledWith("/api/pattern?path=ig"));
    fireEvent.click(screen.getByRole("button", { name: /simulate/i }));
    expect((await screen.findByTestId("pattern-now")).textContent).toMatch(/say go/);
    // the payload is a JsonPane: the choice is shared module state, so name the view; the JSON view shows the string exactly as given
    expect(screen.getByTestId("pattern-json").textContent).toMatch(/aud/);
    expect(screen.getByRole("button", { name: "JSON" })).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "JSON" }));
    expect(screen.getByTestId("pattern-json").textContent).toBe('{"aud":"x"}');
    fireEvent.click(screen.getByTestId("pattern-reset"));
    await waitFor(() => expect(screen.queryByTestId("pattern-now")).toBeNull());
  });
});

describe("the agent chat drives the lab (rule 31, sweep §5)", () => {
  it("a fresh load shows the chat panel first in main, above the walkthrough", async () => {
    mockFetch();
    render(<App />);
    const chat = await screen.findByTestId("chat-panel");
    const main = screen.getByRole("main");
    const kids = [...main.children];
    expect(kids.indexOf(chat)).toBeLessThan(kids.findIndex((n) => n.tagName === "H1"));
    expect(within(chat).getByTestId("chat-note")).toHaveTextContent(/SIMULATED/i);
  });

  it("a hop ask jumps the stepper to that hop (the page's own mechanism)", async () => {
    chatBody = { mode: "mock", reply: "Jumping to step 2.", ok: true, plan: { action: "hop", hop: 2 } };
    mockFetch();
    render(<App />);
    const chat = await screen.findByTestId("chat-panel");
    fireEvent.click(within(chat).getAllByTestId("chat-starter")[1]); // "How does the gateway check the token?"
    await waitFor(() => expect(within(chat).getAllByTestId("chat-msg-agent").length).toBeGreaterThan(0));
    // The stepper jumped to hop 2's first message: the track now names it.
    expect(await screen.findByTestId("track-now")).toHaveTextContent(/Call/);
  });

  it("a held-request ask opens the lab's own approval modal; the plan never decides", async () => {
    chatBody = { mode: "mock", reply: "Opening the simulated held request.", ok: true, plan: { action: "held" } };
    mockFetch();
    render(<App />);
    const chat = await screen.findByTestId("chat-panel");
    fireEvent.click(within(chat).getAllByTestId("chat-starter")[4]); // "Show me a held request"
    await waitFor(() => expect(within(chat).getAllByTestId("chat-msg-agent").length).toBeGreaterThan(0));
    expect(await screen.findByTestId("approval")).toBeTruthy();
  });

  it("an error status renders as a chat error line, never a thrown promise", async () => {
    chatBody = { error: "bad_message", message: "The message is empty." };
    chatStatus = 400; // the mock now honors the status, so the adapter's 400 branch really runs
    mockFetch();
    render(<App />);
    const chat = await screen.findByTestId("chat-panel");
    fireEvent.change(within(chat).getByTestId("chat-input"), { target: { value: "x" } });
    fireEvent.click(within(chat).getByTestId("chat-send"));
    await waitFor(() => expect(within(chat).getAllByTestId("chat-msg-agent").length).toBeGreaterThan(0));
    expect(within(chat).getByTestId("chat-msg-agent")).toHaveTextContent(/empty/);
  });
});
