import {useState} from "react";
import type {Meta,StoryObj} from "@storybook/nextjs-vite";
import {expect,userEvent,within} from "storybook/test";
import {DiceTray} from "./stage-carriage";

function Example(){
  const [captures,setCaptures]=useState<string[]>([]);
  const [error,setError]=useState("");
  return <div style={{width:310}}>
    <DiceTray onRoll={result=>setCaptures(rows=>[...rows,result.text])} onError={setError} rolled={captures.at(-1)??null} error={error}/>
    <p>{captures.length} captured</p>
  </div>;
}
const meta={title:"Stage/Dice tray",component:Example,parameters:{layout:"centered"}} satisfies Meta<typeof Example>;
export default meta;
export const MixedPool:StoryObj<typeof meta>={play:async({canvasElement})=>{
  const ui=within(canvasElement);
  await userEvent.selectOptions(ui.getByLabelText("Dice result mode"),"instant");
  await userEvent.click(ui.getByRole("button",{name:"Clear"}));
  await userEvent.click(ui.getByRole("button",{name:/^Add d6/}));
  await userEvent.click(ui.getByRole("button",{name:/^Add d6/}));
  await userEvent.click(ui.getByLabelText("Increase modifier"));
  await userEvent.click(ui.getByRole("button",{name:"Roll dice"}));
  await expect(ui.getByRole("status")).toHaveTextContent(/^\d+$/);
  await expect(ui.getByText("1 captured")).toBeVisible();
}};

export const AnimatedPersistsBeforeTheFacesSettle:StoryObj<typeof meta>={play:async({canvasElement})=>{
  const ui=within(canvasElement);
  await userEvent.selectOptions(ui.getByLabelText("Dice result mode"),"animated");
  await userEvent.click(ui.getByRole("button",{name:"Clear"}));
  await userEvent.click(ui.getByRole("button",{name:/^Add d20/}));
  await userEvent.click(ui.getByRole("button",{name:"Roll dice"}));
  // Capturing is immediate so closing Stage during the animation cannot lose the roll.
  await expect(ui.getByText("1 captured")).toBeVisible();
  await expect(ui.getByRole("button",{name:"Skip"})).toBeVisible();
  await userEvent.click(ui.getByRole("button",{name:"Skip"}));
  await expect(ui.getByRole("status")).toHaveTextContent(/^\d+$/);
}};

/** One die, eight or twenty, or nothing chosen at all: what surrounds the tray never moves. */
export const TheTrayNeverChangesHeight:StoryObj<typeof meta>={play:async({canvasElement})=>{
  const ui=within(canvasElement),tray=ui.getByRole("group",{name:"Dice tray"}),height=()=>tray.getBoundingClientRect().height;
  await userEvent.selectOptions(ui.getByLabelText("Dice result mode"),"instant");
  const before=height();
  for(const count of [1,8,20]){
    await userEvent.click(ui.getByRole("button",{name:"Clear"}));
    for(let i=0;i<count;i++)await userEvent.click(ui.getByRole("button",{name:/^Add d6/}));
    await expect(height()).toBe(before);
    await userEvent.click(ui.getByRole("button",{name:"Roll dice"}));
    await expect(ui.getByRole("status")).toHaveTextContent(/^\d+$/);
    await expect(height()).toBe(before);
  }
  await userEvent.click(ui.getByRole("button",{name:"Clear"}));
  await userEvent.click(ui.getByRole("button",{name:"Roll dice"}));
  await expect(ui.getByRole("alert")).toHaveTextContent("Choose a die first.");
  await expect(height()).toBe(before);
}};
