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
  await expect(ui.getByRole("status")).toHaveTextContent(/2d6 \+ 1 =/);
  await expect(ui.getByText("1 captured")).toBeVisible();
}};
