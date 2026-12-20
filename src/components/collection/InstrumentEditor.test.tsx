// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import {cleanup,fireEvent,render,screen,waitFor} from "@testing-library/react";
import {afterEach,describe,it,expect,vi} from "vitest";
import {InstrumentEditor} from "./InstrumentEditor";
const fixture={schemaVersion:1 as const,title:"Synthetic instrument",items:[{id:"score",label:"Score",type:"integer" as const}]};
afterEach(()=>{cleanup();vi.restoreAllMocks();});
it("closes preview independently and retains manual draft edits without saving",()=>{
 const save=vi.fn(),publish=vi.fn(),close=vi.fn();
 render(<InstrumentEditor initial={fixture} version={0} disabled={false} onSave={save} onPublish={publish} onCancel={close}/>);
 fireEvent.change(screen.getByLabelText("Instrument title"),{target:{value:"Edited"}});
 fireEvent.click(screen.getByRole("button",{name:"Preview instrument"}));
 fireEvent.click(screen.getByRole("button",{name:"Close preview"}));
 expect(screen.queryByText(/Preview —/)).toBeNull();
 expect(screen.getByLabelText("Instrument title")).toHaveValue("Edited");
 for(const action of [save,publish,close])expect(action).not.toHaveBeenCalled();
});
describe("instrument draft close protection",()=>{
 it("closes untouched drafts without prompting, but protects edits and permits confirmed discard",()=>{
   const confirm=vi.spyOn(window,"confirm").mockReturnValue(false);const close=vi.fn();
   render(<InstrumentEditor initial={fixture} version={0} disabled={false} onSave={vi.fn()} onPublish={vi.fn()} onCancel={close}/>);
   fireEvent.click(screen.getByRole("button",{name:"Close draft"}));expect(close).toHaveBeenCalledTimes(1);expect(confirm).not.toHaveBeenCalled();
   fireEvent.change(screen.getByLabelText("Instrument title"),{target:{value:"Edited"}});fireEvent.click(screen.getByRole("button",{name:"Close draft"}));expect(confirm).toHaveBeenCalled();expect(close).toHaveBeenCalledTimes(1);expect(screen.getByLabelText("Instrument title")).toHaveValue("Edited");
   confirm.mockReturnValue(true);fireEvent.click(screen.getByRole("button",{name:"Close draft"}));expect(close).toHaveBeenCalledTimes(2);
 });
 it("retains dirty state after a rejected save and resets it after a successful save",async()=>{
   const confirm=vi.spyOn(window,"confirm").mockReturnValue(false);const close=vi.fn();const save=vi.fn().mockResolvedValueOnce(false).mockResolvedValueOnce(true);
   render(<InstrumentEditor initial={fixture} version={0} disabled={false} onSave={save} onPublish={vi.fn()} onCancel={close}/>);
   fireEvent.change(screen.getByLabelText("Instrument title"),{target:{value:"Edited"}});fireEvent.click(screen.getByRole("button",{name:"Save draft"}));await waitFor(()=>expect(screen.getByRole("button",{name:"Close draft"})).toBeEnabled());fireEvent.click(screen.getByRole("button",{name:"Close draft"}));expect(confirm).toHaveBeenCalledTimes(1);expect(close).not.toHaveBeenCalled();
   fireEvent.click(screen.getByRole("button",{name:"Save draft"}));await waitFor(()=>expect(screen.getByRole("button",{name:"Close draft"})).toBeEnabled());fireEvent.click(screen.getByRole("button",{name:"Close draft"}));expect(confirm).toHaveBeenCalledTimes(1);expect(close).toHaveBeenCalledTimes(1);
 });
});
