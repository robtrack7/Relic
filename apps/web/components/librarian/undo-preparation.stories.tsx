import type {Meta,StoryObj} from "@storybook/nextjs-vite";
import {expect,fn,userEvent,within} from "storybook/test";
import {UndoPreparation} from "./undo-preparation";
import "../../app/globals.css";

const meta:Meta<typeof UndoPreparation>={title:"Librarian/Undo preparation",component:UndoPreparation,
  args:{plans:[{session:"The final census",board:"The Forgetting"}],undo:fn(async()=>{})}};
export default meta;

export const LaterEdit:StoryObj<typeof UndoPreparation>={
  args:{undo:async show=>show("You have changed the scenes since, so nothing was undone.")},
  play:async({canvasElement})=>{
    const ui=within(canvasElement);
    await userEvent.click(ui.getByRole("button",{name:"Undo this…"}));
    await userEvent.click(ui.getByRole("button",{name:"Undo all of it"}));
    await expect(await ui.findByRole("alert")).toBeVisible();
    await expect(ui.queryByRole("button",{name:"Undo all of it"})).toBeNull();
    await userEvent.click(ui.getByRole("button",{name:"Close"}));
    await expect(ui.queryByRole("dialog")).toBeNull();
  }
};

export const ReviewCampaign:StoryObj<typeof UndoPreparation>={
  play:async({canvasElement,args})=>{
    const ui=within(canvasElement);
    const trigger=ui.getByRole("button",{name:"Undo this…"});
    await userEvent.click(trigger);
    const prompt=within(ui.getByRole("dialog",{name:"Undo all of this?"}));
    await expect(prompt.getByText("The final census")).toBeVisible();
    await expect(prompt.getByText("The Forgetting")).toBeVisible();
    await userEvent.click(prompt.getByRole("button",{name:"Keep it"}));
    await expect(args.undo).not.toHaveBeenCalled();
    await expect(trigger).toHaveFocus();
    await userEvent.click(trigger);
    await userEvent.click(prompt.getByRole("button",{name:"Undo all of it"}));
    await expect(args.undo).toHaveBeenCalledTimes(1);
  }
};
