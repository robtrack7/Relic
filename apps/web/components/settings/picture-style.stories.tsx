import type {Meta,StoryObj} from "@storybook/nextjs-vite";
import {expect,userEvent,within} from "storybook/test";
import {USUAL,wordingOf} from "@/lib/art/template";
import {PictureStyleFields} from "./picture-style";

const meta={title:"Settings/Picture style",component:PictureStyleFields,parameters:{layout:"padded"},
  decorators:[Story=><form style={{maxWidth:580}}><Story/></form>]} satisfies Meta<typeof PictureStyleFields>;
export default meta;
type Story=StoryObj<typeof meta>;

export const Usual:Story={args:{saved:USUAL}};

export const EditsStayWithTheirStyle:Story={args:{saved:{on:true,preset:"painted",...wordingOf("painted")}},play:async({canvasElement})=>{
  const at=within(canvasElement),look=()=>at.getByRole<HTMLTextAreaElement>("textbox",{name:/^Look/});
  await userEvent.clear(look());await userEvent.type(look(),"Gouache on board");
  await userEvent.click(at.getByRole("radio",{name:"Woodcut"}));
  await expect(look().value).toContain("woodblock");
  await userEvent.click(at.getByRole("radio",{name:"Painted fantasy"}));
  await expect(look()).toHaveValue("Gouache on board");
  await userEvent.click(at.getByText("See what is sent"));
  await userEvent.selectOptions(at.getByRole("combobox",{name:"Example"}),"map");
  await expect(at.getByLabelText("Words sent")).toHaveTextContent(/Gouache on board\..*directly above/);
  await userEvent.click(at.getByRole("button",{name:"Reset to the usual wording"}));
  await expect(look().value).toContain("Oil painting");
}};

/** The look comes from what the GM added. Until it has been read there is nothing to edit, and it can be read again. */
export const FromYourPictures:Story={args:{uploads:true,saved:{on:true,preset:"yours",look:"Loose gouache with dry edges.",palette:"Rust and slate.",avoid:"Photographs."}},play:async({canvasElement})=>{
  const at=within(canvasElement);
  await expect(at.getByRole("radio",{name:"From your pictures"})).toBeChecked();
  await expect(at.getByRole("textbox",{name:/^Look/})).toHaveValue("Loose gouache with dry edges.");
  await userEvent.click(at.getByRole("button",{name:"Look at my pictures again"}));
  await expect(at.queryByRole("textbox",{name:/^Look/})).toBeNull();
  await expect(at.getByText(/up to 8 of your newest pictures/)).toBeVisible();
}};

export const TemplateOff:Story={args:{saved:{...USUAL,on:false}},play:async({canvasElement})=>{
  const at=within(canvasElement);
  await userEvent.click(at.getByText("See what is sent"));
  await expect(at.getByLabelText("Words sent")).toHaveTextContent(/^A weary bridge warden in a patched blue coat, lantern raised\.$/);
}};
