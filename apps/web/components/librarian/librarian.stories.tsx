import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, fn, userEvent, within } from "storybook/test";
import { useMemo, useState } from "react";

import "../../app/globals.css";
import { Librarian } from "@/components/desk/librarian";
import { SagaPreview } from "./saga-preview";
import { WorkspaceShell } from "@/components/workspace/workspace-shell";
import { LIBRARIAN_COMPOSITION, librarianFixtureRequest, type LibrarianFixtureState } from "./librarian.fixtures";

const followSource = fn();
const meta = {
  title: "Librarian/Conversation",
  parameters: { layout: "fullscreen", backgrounds: { disable: true }, a11y: { test: "error" } }
} satisfies Meta;
export default meta;
type Story = StoryObj<typeof meta>;

function ConversationStudy({ state = "ready", narrow = false }: { state?: LibrarianFixtureState; narrow?: boolean }) {
  const request = useMemo(() => librarianFixtureRequest(state), [state]);
  const [open, setOpen] = useState(true);
  const [source, setSource] = useState("");
  return <div style={{ width: narrow ? "min(420px, 100%)" : "100%" }}>
    <WorkspaceShell height="100dvh" rightOpen={open} onRightOpenChange={setOpen} minCenterWidth={0}
      rightCarriage={{ id: "librarian", label: "Librarian", title: "Librarian", variant: "librarian", defaultWidth: narrow ? 320 : 380,
        render: carriage => <Librarian {...carriage} carriage={carriage} onOpenChange={setOpen} compositionId={LIBRARIAN_COMPOSITION} compositionName="Blackwater Board"
          focusCardId={null} focusLabel={null} selectedCardIds={[]} request={request} here={() => ({ x: 0, y: 0 })}
          onFollowSource={ref => { followSource(ref); setSource(ref.label); }} onActed={fn()} /> }}>
      <p style={{ margin: "100px 24px", maxWidth: 280, color: "var(--ink-quiet)", font: "13px/1.6 var(--font-ui)" }}>Storybook conversation fixture. Requests use authored responses and make no world changes.</p>
      {source ? <p role="status" style={{ margin: 24, fontFamily: "var(--font-ui)" }}>Source opened: {source}</p> : null}
    </WorkspaceShell>
  </div>;
}

export const GroundedConversation: Story = { render: () => <ConversationStudy />,
  play: async ({ canvasElement }) => {
    const scene = within(canvasElement);
    const citation = await scene.findByRole("button", { name: "Open citation 1: Tide ledger · folio 9" });
    await userEvent.click(citation);
    await expect(scene.getByText("Source opened: Tide ledger · folio 9")).toBeVisible();
  }
};
const titleReview=fn(async (_draft:Record<string,unknown>,_ink:boolean)=>{});
const rejectDraft=fn(async ()=>{});
const titleDraft={title:"The Forgetting",session:"The final census",scenes:[{title:"The gate"}]};
const prepReview=fn(async (_draft:Record<string,unknown>,_ink:boolean)=>{});
const prepDraft={title:"The crossing",intent:"Find the ledger",scenes:[
  {title:"A gate",place:2,beats:[{body:"Knock",subjects:[1]}]}
]};
export const ReviseSession: Story = {
  render:()=> <div style={{width:300}}>
    <SagaPreview proposal={prepDraft} sessionLabels={["June","The Archive"]} apply={prepReview} reject={rejectDraft}/>
  </div>,
  play:async({canvasElement})=>{
    const ui=within(canvasElement);
    await userEvent.click(ui.getByText("Scenes · 1"));
    await userEvent.click(ui.getByText("A gate",{selector:"summary"}));
    await expect(ui.getByText("The Archive")).toBeVisible();
    await userEvent.click(ui.getByText("Beats · 1"));
    await userEvent.click(ui.getByText("Beat 1"));
    await userEvent.click(ui.getByText("Subjects · 1"));
    await expect(ui.getByText("June")).toBeVisible();
    await userEvent.type(ui.getByRole("textbox",{name:"Body"})," twice");
    await userEvent.click(ui.getByRole("button",{name:"Accept"}));
    await expect(prepReview).toHaveBeenCalledWith({...prepDraft,scenes:[
      {title:"A gate",place:2,beats:[{body:"Knock twice",subjects:[1]}]}
    ]},true);
  }
};
export const ReviseTitles: Story = {
  render:()=> <div style={{width:300}}>
    <p>A session already uses “The final census”. Change the session title.</p>
    <SagaPreview proposal={titleDraft} apply={titleReview} reject={rejectDraft}/>
  </div>,
  play:async({canvasElement})=>{
    const ui=within(canvasElement);
    await userEvent.click(ui.getByText("Scenes · 1"));
    await userEvent.click(ui.getByText("The gate",{selector:"summary"}));
    const session=ui.getByRole("textbox",{name:"Session title"});
    await expect(session).toHaveAttribute("maxlength","120");
    await userEvent.clear(session);
    await userEvent.type(session,"The sealed registry");
    await expect(ui.getByRole("textbox",{name:"Campaign title"})).toHaveValue(titleDraft.title);
    await userEvent.click(ui.getByRole("button",{name:"Accept"}));
    await expect(titleReview).toHaveBeenCalledWith({...titleDraft,session:"The sealed registry"},true);
  }
};
export const ResumeCampaign: Story = {
  render:()=> <ConversationStudy state="conflict" narrow/>,
  play:async({canvasElement})=>{
    const ui=within(canvasElement);
    await userEvent.click(await ui.findByRole("tab",{name:/Review/}));
    await expect(ui.getByRole("button",{name:/Link June/})).toBeVisible();
    await expect(ui.getByRole("button",{name:"Accept"})).toBeDisabled();
    const rename=ui.getByRole("button",{name:"Rename draft and links"});
    await expect(rename).toBeDisabled();
    await userEvent.type(ui.getByLabelText("New draft name"),"Juno");
    await userEvent.click(rename);
    await userEvent.click(await ui.findByText("Review and edit wording"));
    await expect(await ui.findByRole("button",{name:"Accept"})).toBeEnabled();
    await userEvent.click(ui.getByText(/Cast · 1/));
    await expect(ui.getByText("Juno",{selector:"summary"})).toBeVisible();
  }
};
export const JobRunning: Story = { render: () => <ConversationStudy state="job" />,
  play: async ({ canvasElement }) => {
    const ui = within(canvasElement);
    const list = await ui.findByRole("region", { name: "Checklist" });
    await expect(within(list).getByRole("status")).toHaveTextContent("3 of 5");
    await expect(within(list).queryByRole("button", { name: "Continue" })).toBeNull();
    await expect(ui.getByRole("button", { name: /Stop/ })).toBeEnabled();
    await userEvent.click(within(list).getByRole("button", { name: /Wheel Pit/ }));
    await expect(ui.getByText("Source opened: The Wheel Pit")).toBeVisible();
  }
};
export const JobPaused: Story = { render: () => <ConversationStudy state="paused" narrow />,
  play: async ({ canvasElement }) => {
    const ui = within(canvasElement);
    await expect(await ui.findByText("Paused after 20 minutes.")).toBeVisible();
    await expect(ui.getByRole("button", { name: "Continue" })).toBeEnabled();
    await userEvent.click(ui.getByRole("button", { name: "Leave the rest" }));
    await expect(ui.queryByRole("region", { name: "Checklist" })).toBeNull();
  }
};
export const EmptyConversation: Story = { render: () => <ConversationStudy state="empty" /> };
export const ScrollableHistory: Story = { render: () => <ConversationStudy state="overflow" /> };
export const Unavailable: Story = { render: () => <ConversationStudy state="unavailable" /> };
export const NarrowCarriage: Story = { render: () => <ConversationStudy narrow /> };
export const SubmitAndKeepDraft: Story = { render: () => <ConversationStudy />,
  play: async ({ canvasElement }) => {
    const scene = within(canvasElement);
    await scene.findByText("Ready to send");
    const input = scene.getByRole("textbox", { name: "Ask the Librarian" });
    await userEvent.type(input, "Read the tide ledger.");
    await userEvent.keyboard("{Enter}");
    await userEvent.type(input, "Keep this next question");
    await scene.findByText("Ready to send");
    await userEvent.click(scene.getByRole("button", { name: "Collapse Librarian carriage" }));
    // The launcher returns once the carriage has finished withdrawing.
    await userEvent.click(await scene.findByRole("button", { name: "Open Librarian carriage" }));
    await expect(scene.getByRole("textbox", { name: "Ask the Librarian" })).toHaveValue("Keep this next question");
  }
};
export const InterruptedRequest: Story = { render: () => <ConversationStudy state="interrupted" />,
  play: async ({ canvasElement }) => {
    const scene = within(canvasElement);
    await scene.findByText("Ready to send");
    await userEvent.type(scene.getByRole("textbox", { name: "Ask the Librarian" }), "What does the ledger record?");
    await userEvent.click(scene.getByRole("button", { name: "Send message" }));
    await expect(await scene.findByRole("alert")).toHaveTextContent("connection was interrupted");
    await expect(scene.getByRole("textbox", { name: "Ask the Librarian" })).toHaveValue("What does the ledger record?");
    await expect(scene.getByRole("button", { name: "Send message" })).toBeEnabled();
  }
};
