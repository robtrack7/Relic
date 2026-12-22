import { act, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
vi.mock("@/app/narrative/shelf", () => ({ openShelf: vi.fn(), shelve: vi.fn() }));
import { useDeskShelf } from "@/components/desk/desk-shelf";
import type { DeskStore } from "@/components/desk/use-desk";
import type { ShelfAnswer, ShelfItem } from "@/lib/story/shelf";
import { asCardId, type CardId } from "@/lib/world/model";

const IDEA: ShelfItem = { id: "idea", title: "Salt in the grain", is: "idea" };
function desk(answer: ShelfAnswer, items: readonly ShelfItem[] = [IDEA]) {
  const store = { byId: new Map([["card", { cardId: "card", objectId: "who", body: "Ines Tarrow", representation: null }]]), remove: vi.fn(), pullIn: vi.fn(async () => [asCardId("new")]) };
  const server = { open: vi.fn(async () => items), change: vi.fn(async () => answer) }, onLanded = vi.fn();
  let aside: (ids: readonly CardId[]) => void = () => {};
  const controls = { current: { landing: () => ({ x: 5, y: 6 }), reveal: () => {}, show: () => {}, at: () => ({ x: 70, y: 80 }) } };
  function Board() { const { shelf, element } = useDeskShelf({ store: store as unknown as DeskStore, controls, onLanded, server }); aside = shelf.aside; return element(null); }
  render(<Board />);
  return { store, server, onLanded, aside: () => act(() => aside([asCardId("card")])) };
}
const chip = async () => { if (!screen.queryByRole("region", { name: "Shelf" })) fireEvent.click(screen.getByRole("button", { name: /^Shelf/ })); return screen.findByRole("button", { name: /Put on the board$/ }); };

describe("the shelf on a board", () => {
  it("lands what is dropped exactly where it was let go", async () => {
    const { store, onLanded } = desk({ items: [], placed: "note" }), held = await chip();
    fireEvent.pointerDown(held, { button: 0, clientX: 10, clientY: 10, pointerId: 1 });
    fireEvent.pointerMove(window, { clientX: 300, clientY: 200, pointerId: 1 });
    fireEvent.pointerUp(window, { clientX: 300, clientY: 200, pointerId: 1 });
    await waitFor(() => expect(store.pullIn).toHaveBeenCalledWith([expect.objectContaining({ objectId: "note" })], { x: 70, y: 80 }, true));
    await waitFor(() => expect(onLanded).toHaveBeenCalledWith(["new"]));
  });
  it("places with the keyboard where the GM is looking", async () => {
    const { store } = desk({ items: [], placed: "note" });
    fireEvent.keyDown(await chip(), { key: "Enter" });
    await waitFor(() => expect(store.pullIn).toHaveBeenCalledWith([expect.anything()], { x: 5, y: 6 }, false));
  });
  it("takes a card off the board only once the shelf has it", async () => {
    const { store, aside } = desk({ items: [{ id: "who", title: "Ines Tarrow", is: "card", kind: "person" }] }, []);
    aside();
    expect(store.remove).not.toHaveBeenCalled();
    await waitFor(() => expect(store.remove).toHaveBeenCalledWith(["card"]));
  });
  it("leaves the card alone and says why when it can't be set aside", async () => {
    const { store, aside } = desk({ problem: "A thread runs through the whole story, so it can’t be set aside." }, []);
    aside();
    expect((await screen.findByRole("status")).textContent).toContain("A thread runs through");
    expect(store.remove).not.toHaveBeenCalled();
    await waitFor(() => expect(screen.queryByText("Ines Tarrow")).toBeNull());
  });
});
