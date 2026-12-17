// @vitest-environment jsdom
import "@testing-library/jest-dom/vitest";
import {useState} from "react";
import {it,afterEach,vi,expect} from "vitest";
import {render,screen,fireEvent,cleanup} from "@testing-library/react";
import type {Entry} from "@/lib/protocol/structured";
import {PhaseDuration} from "./PhaseDuration";
afterEach(()=>{cleanup();vi.restoreAllMocks()});
function Example(){
 const [v,change]=useState<Entry["values"]>({description:"Existing rationale"});
 return <><PhaseDuration disabled={false} values={v} onChange={change}/><output>{JSON.stringify(v)}</output></>;
}
const set=(name:string,value:string)=>fireEvent.change(screen.getByLabelText(name),{target:{value}});
const read=()=>JSON.parse(screen.getByRole("status").textContent!);
it("retains prose and leaves range defaults open",()=>{
 render(<Example/>);
 expect(read()).toEqual({description:"Existing rationale"});
 set("Duration specification","Range");set("Time unit","Days");
 set("Minimum duration","5");set("Maximum duration","10");
 expect(read()).toEqual({description:"Existing rationale",durationMode:"Range",durationUnit:"Days",minimum:5,maximum:10});
 set("Planned default (optional)","7");expect(read().plannedDefault).toBe(7);
 set("Planned default (optional)","");expect(read()).not.toHaveProperty("plannedDefault");
});
it("protects entered values when changing modes and removes only confirmed fields",()=>{
 render(<Example/>);
 set("Duration specification","Fixed");set("Time unit","Hours");set("Fixed duration","1.5");
 const ask=vi.spyOn(window,"confirm").mockReturnValue(false);
 set("Duration specification","Range");expect(read().duration).toBe(1.5);
 ask.mockReturnValue(true);set("Duration specification","");
 expect(read()).toEqual({description:"Existing rationale"});
});
it("disables the duration editor while a save is pending",()=>{
 render(<PhaseDuration disabled values={{durationMode:"Fixed"}} onChange={vi.fn()}/>);
 expect(screen.getByLabelText("Fixed duration")).toBeDisabled();
});
