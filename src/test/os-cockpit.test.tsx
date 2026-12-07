import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { CockpitDemo, VisualCockpit } from "@/components/os/visual-cockpit";
afterEach(cleanup);
describe("Visual OS",()=>{
 it("shows a clear demo distinction and lets the user interact",async()=>{
  render(<CockpitDemo onRetry={vi.fn()}/>);
  expect(screen.getByText(/données fictives, aucune sauvegarde/)).toBeInTheDocument();
  fireEvent.change(screen.getByRole("textbox",{name:"Capture rapide"}),{target:{value:"Une idée"}});
  fireEvent.click(screen.getByRole("button",{name:"Capturer"}));
  await waitFor(()=>expect(screen.getByText(/Capturé dans cette démo/)).toBeInTheDocument());
  fireEvent.click(screen.getByRole("button",{name:"Commencer"}));
  fireEvent.click(screen.getByRole("button",{name:"Simuler une validation"}));
  expect(screen.getByText("40%")).toBeInTheDocument();
 });
 it("does not invent live missions or values and keeps failed capture text",async()=>{
  render(<VisualCockpit tasks={[]} focus={[]} userId="real" owner organisation="Organisation test" capacity={180} setCapacity={vi.fn()} outstanding={0} inboxCount={0} onOpen={vi.fn()} onCapture={async()=>{throw new Error("offline")}} onFinance={vi.fn()} onInbox={vi.fn()}/>);
  expect(screen.getByText(/Aucune priorité exécutable/)).toBeInTheDocument();
  const field=screen.getByRole("textbox",{name:"Capture rapide"});
  fireEvent.change(field,{target:{value:"Ne pas perdre"}});
  fireEvent.click(screen.getByRole("button",{name:"Capturer"}));
  await waitFor(()=>expect(screen.getByText(/Non enregistré/)).toBeInTheDocument());
  expect(field).toHaveValue("Ne pas perdre");
 });
});
