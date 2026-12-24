import type { Meta, StoryObj } from "@storybook/nextjs-vite";
import { expect, fn, userEvent, waitFor, within } from "storybook/test";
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
const panelOf = (canvasElement: HTMLElement) => within(canvasElement.ownerDocument.body);
export const Chats: Story = { render: () => <ConversationStudy state="chats" />,
  play: async ({ canvasElement }) => {
    const ui = panelOf(canvasElement);
    await userEvent.click(await ui.findByRole("button", { name: "What connects the missing crews to the quay?" }));
    const menu = within(await ui.findByRole("dialog", { name: "Chats" }));
    await waitFor(() => expect(menu.getByRole("button", { name: /^Rival guilds/ })).toBeVisible());
    await userEvent.click(menu.getByRole("button", { name: "Archived · 1" }));
    await waitFor(() => expect(menu.getByRole("button", { name: /Names for the salt families/ })).toBeVisible());
    // Its colours are only true once it has finished fading in.
    await waitFor(() => expect(ui.getByRole("dialog", { name: "Chats" }).getAnimations({ subtree: true }).filter(a => a.playState === "running")).toHaveLength(0));
  }
};
export const SwitchingChats: Story = { render: () => <ConversationStudy state="chats" />,
  play: async ({ canvasElement }) => {
    const ui = panelOf(canvasElement);
    await userEvent.click(await ui.findByRole("button", { name: "What connects the missing crews to the quay?" }));
    await userEvent.type(await ui.findByRole("searchbox", { name: "Search chats" }), "rival");
    await userEvent.click(await within(ui.getByRole("list", { name: "Chats found" })).findByRole("button", { name: /^Rival guilds/ }));
    await expect(await ui.findByRole("button", { name: "Rival guilds for the harbour" })).toBeVisible();
    await waitFor(() => expect(ui.queryByText(/The tide ledger places/)).toBeNull());
    await userEvent.click(ui.getByRole("button", { name: "Rival guilds for the harbour" }));
    await userEvent.click(await ui.findByRole("button", { name: /Continue in a new chat/ }));
    await userEvent.click(await ui.findByText("Carried over from “Rival guilds for the harbour”"));
    await expect(ui.getByText(/tracing three missing crews/)).toBeVisible();
    await expect(ui.getByRole("button", { name: "New chat", expanded: false })).toBeVisible();
  }
};
export const NotesForTheLibrarian: Story = { render: () => <ConversationStudy state="chats" />,
  play: async ({ canvasElement }) => {
    const ui = panelOf(canvasElement);
    await userEvent.click(within(await ui.findByRole("group", { name: "Suggested note" })).getByRole("button", { name: "This world" }));
    await waitFor(() => expect(ui.queryByRole("group", { name: "Suggested note" })).toBeNull());
    await userEvent.click(ui.getByRole("button", { name: "What connects the missing crews to the quay?" }));
    await userEvent.click(await ui.findByRole("button", { name: "Notes for the Librarian" }));
    await waitFor(() => expect(ui.getByRole("textbox", { name: "This world" })).toHaveValue("Leave out undead"));
    await userEvent.type(ui.getByRole("textbox", { name: "All your worlds" }), " Short scenes.");
    await userEvent.type(ui.getByRole("textbox", { name: "How this world sounds" }), "Dry and clipped.");
    await userEvent.click(ui.getByRole("button", { name: "Save" }));
    await expect(await ui.findByText("Saved.")).toBeVisible();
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
    await expect(ui.getByRole("button",{name:/Use this June/})).toBeVisible();
    await expect(ui.getByRole("button",{name:"Accept"})).toBeDisabled();
    const rename=ui.getByRole("button",{name:"Use this name"});
    await expect(rename).toBeDisabled();
    await userEvent.type(ui.getByLabelText("A different name"),"Juno");
    await userEvent.click(rename);
    await userEvent.click(await ui.findByText("Read it and change the wording"));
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
/** Three ideas to choose from. Those offered before are still there to go back to. */
export const CampaignIdeas: Story = { render: () => <ConversationStudy state="pitches" narrow />,
  play: async ({ canvasElement }) => {
    const ui = within(canvasElement), ideas = await ui.findByRole("list", { name: "Ideas" });
    expect(within(ideas).getAllByRole("listitem")).toHaveLength(3);
    await userEvent.click(ui.getByText("Earlier ideas (3)"));
    await expect(ui.getByRole("button", { name: "Start from “Nine Weddings”" })).toBeVisible();
    await userEvent.click(within(ideas).getByRole("button", { name: "Start from “Seed Debt”" }));
    await expect(await ui.findByText("Start from “Seed Debt”")).toBeVisible();
    expect(ui.queryByRole("list", { name: "Ideas" })).toBeNull();
  }
};
/** Quick questions about a new story. A tap answers one, and what was typed is kept when they look at the others. */
export const StoryQuestions: Story = { render: () => <ConversationStudy state="asking" narrow />,
  play: async ({ canvasElement }) => {
    const ui = within(canvasElement), heart = within(await ui.findByRole("group", { name: "Where does your idea belong in the story?" })), send = ui.getByRole("button", { name: "Send answers" });
    await expect(send).toBeDisabled();
    for (const row of heart.getAllByRole("radio")) expect(row.closest("label")!.getBoundingClientRect().height).toBeGreaterThanOrEqual(44);
    await userEvent.click(heart.getByRole("radio", { name: "Something else" }));
    await userEvent.type(heart.getByRole("textbox"), "It happens twice");
    await userEvent.click(heart.getByRole("radio", { name: /^It builds to it/ }));
    await userEvent.click(heart.getByRole("radio", { name: "Something else" }));
    await expect(heart.getByRole("textbox")).toHaveValue("It happens twice");
    await userEvent.click(within(ui.getByRole("group", { name: "What do you most want done well?" })).getByRole("radio", { name: /^The people/ }));
    await expect(ui.getByText(/What you skip is left to the Librarian/)).toBeVisible();
    await userEvent.click(ui.getByRole("button", { name: "Leave out Old sketch" }));
    await waitFor(() => expect(ui.queryByText(/Old sketch/)).toBeNull());
    await userEvent.click(ui.getByRole("button", { name: "Send answers" }));
    const said = await ui.findByText(/It happens twice/);
    expect(said.textContent).toBe("Where does your idea belong in the story? It happens twice\nWhat do you most want done well? The people\nWhat are the players up against? You decide");
    expect(ui.queryByRole("region", { name: "Questions about your story" })).toBeNull();
  }
};
/** Typing instead of tapping sends what was tapped along with it. */
export const TypingBesideQuestions: Story = { render: () => <ConversationStudy state="asking" narrow />,
  play: async ({ canvasElement }) => {
    const ui = within(canvasElement);
    await userEvent.click(within(await ui.findByRole("group", { name: "What are the players up against?" })).getByRole("radio", { name: /^A group/ }));
    await userEvent.type(ui.getByRole("textbox", { name: "Ask the Librarian" }), "and they are all cousins{Enter}");
    expect((await ui.findByText(/all cousins/)).textContent).toBe("What are the players up against? A group\nand they are all cousins");
  }
};
/** The story read back before anything is made. Every line can be changed, and suggestions are marked as such. */
export const TheStoryIHeard: Story = { render: () => <ConversationStudy state="heard" narrow />,
  play: async ({ canvasElement }) => {
    const ui = within(canvasElement), against = await ui.findByRole("textbox", { name: /^Who stands in the way.*Suggested$/ });
    await expect(ui.getByText(/6 lines are suggested/)).toBeVisible();
    await userEvent.clear(against);
    await userEvent.type(against, "The steward’s own family");
    await userEvent.tab();
    await waitFor(() => expect(ui.getByRole("textbox", { name: /^Who stands in the way\?*$/ })).toHaveValue("The steward’s own family"));
    await expect(ui.getByText(/5 lines are suggested/)).toBeVisible();
    await userEvent.click(ui.getByRole("button", { name: "Build this story" }));
    await expect(await ui.findByText("Build this story")).toBeVisible();
  }
};
/** A few things to ask, put in the box to be changed or sent. They step aside once the GM writes their own. */
export const EmptyConversation: Story = { render: () => <ConversationStudy state="empty" />,
  play: async ({ canvasElement }) => {
    const ui = panelOf(canvasElement), box = await ui.findByRole("textbox", { name: "Ask the Librarian" });
    const [first] = within(await ui.findByRole("list", { name: "Things to ask" })).getAllByRole("button");
    await userEvent.click(first!);
    await expect(box).toHaveValue(first!.textContent);
    await userEvent.type(box, " by the harbour");
    await expect(ui.queryByRole("list", { name: "Things to ask" })).toBeNull();
  }
};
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
