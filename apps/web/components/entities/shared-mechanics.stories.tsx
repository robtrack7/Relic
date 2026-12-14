import type {Meta,StoryObj} from "@storybook/nextjs-vite";
import {expect,userEvent,within} from "storybook/test";
import {SharedMechanics} from "./shared-mechanics";
import "../../app/globals.css";

const meta={title:"Entities/Shared mechanics",component:SharedMechanics,args:{world:"fixture",holder:{objectId:"nara"}}} satisfies Meta<typeof SharedMechanics>;
export default meta;
export const CreateInline:StoryObj<typeof meta>={
  play:async({canvasElement})=>{
    const ui=within(canvasElement);
    await userEvent.click(ui.getByText("Spells, equipment & abilities"));
    await userEvent.click(await ui.findByRole("button",{name:"Create & link"}));
    await userEvent.type(ui.getByLabelText("Name"),"Silver echo");
    await userEvent.type(ui.getByLabelText("Default roll (optional)"),"2d6+3");
    await expect(ui.getByLabelText("Name")).toHaveValue("Silver echo");
    await userEvent.click(ui.getByRole("button",{name:"Cancel"}));
    await expect(ui.getByLabelText("Find in this world")).toBeVisible();
  }
};
