"use client";
import {Form,Field} from "./ProfileForms";
import {addMember} from "@/app/studies/[studyId]/team/actions";
export function TeamForm({study}:{study:string}){
  return <Form action={addMember} submit="Add member"><input type="hidden" name="study_id" value={study}/><Field name="email" label="Existing BlindStats account email" max={320} type="email" required/></Form>;
}
