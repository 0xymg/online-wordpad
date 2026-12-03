import type { Node as PMNode } from "prosemirror-model";
import { Plugin, type Command } from "prosemirror-state";
import { splitListItemKeepMarks } from "prosemirror-schema-list";
import { chainCommands, createParagraphNear, liftEmptyBlock, newlineInCode, splitBlockAs, splitBlockKeepMarks } from "prosemirror-commands";
import { documentStyles,resolveStyle } from "./document-styles";
import { effectiveParagraph, lineMetricFamily } from "./paragraph-format";
export function paragraphStylePlugin(){
 // ProseMirror shares unchanged nodes between revisions. Imported paragraph
 // properties may contain XML, so resolve their metric profile just once.
 const checked = new WeakSet<PMNode>();
 return new Plugin({appendTransaction(transactions,_old,state){
 let tr=state.tr;
 // ProseMirror reuses the paragraph DOM when only child marks change. Change
 // an internal attribute when the font profile changes so its CSS is redrawn.
 if(transactions.some(transaction=>transaction.docChanged)){
  state.doc.descendants((node,pos)=>{
   // Canonical note projection owns this cache, including nested list bodies.
   // Refreshing its derived paragraphs independently would cross the note's
   // read-only boundary and could reset on the next canonical projection.
   if(node.attrs.noteOwnerId)return false;
   if(!["paragraph","heading"].includes(node.type.name))return;
   if(checked.has(node))return false;
   const format=effectiveParagraph(node);
   if(format.lineMode==="multiple"&&format.lineBasis==="font"){
    const family=lineMetricFamily(node);
    if(node.attrs.lineMetricFamily!==family){
     tr.setNodeMarkup(pos,undefined,{...node.attrs,lineMetricFamily:family});
     return false;
    }
   }
   checked.add(node);
   return false;
  });
 }
 const parent=state.selection.$from.parent;
 if(!state.selection.empty||parent.content.size||!parent.attrs.styleId||state.storedMarks!==null){
  if(!tr.docChanged)return null;
  if(state.storedMarks!==null)tr=tr.setStoredMarks(state.storedMarks);
  return tr.setMeta("addToHistory",false);
 }
 const text=parent.attrs.styleText||resolveStyle(documentStyles(state.doc.attrs.layout),parent.attrs.styleId).text,m=state.schema.marks;
 const marks=[...(text.kerning!==undefined&&m.nativeKerning?[m.nativeKerning.create({threshold:text.kerning})]:[]),m.fontFamily.create({family:text.family}),m.fontSize.create({size:`${text.size}pt`}),m.textColor.create({color:text.color})];
 if(text.bold)marks.push(m.strong.create());if(text.italic)marks.push(m.em.create());if(text.underline)marks.push(m.underline.create());
 return tr.setStoredMarks(marks).setMeta("addToHistory",false);
}});}
export const splitStyledParagraph:Command=(state,dispatch)=>{
 const parent=state.selection.$from.parent;
 if((!parent.attrs.styleId&&!parent.attrs.styleText&&!parent.attrs.docxProperties)||!["paragraph","heading"].includes(parent.type.name))return false;
 return splitBlockAs((node,atEnd)=>{
  if(node.type.name==="heading"&&atEnd){const style=resolveStyle(documentStyles(state.doc.attrs.layout),"Normal");return {type:state.schema.nodes.paragraph,attrs:{styleId:"Normal",styleText:style.text,styleParagraph:style.paragraph}};}
  return {type:node.type,attrs:{...node.attrs,...(!node.attrs.styleId ? {paragraphFormat:effectiveParagraph(node)} : {}),docxProperties:null}};
 })(state, dispatch && (tr => {
  const next = tr.selection.$from.parent;
  if (next.type === parent.type && next.attrs.styleId === parent.attrs.styleId) {
   if (state.storedMarks) tr.setStoredMarks(state.storedMarks);
   else if (state.selection.$from.parentOffset) tr.ensureMarks(state.selection.$from.marks());
  }
  dispatch(tr);
 }));
};

export const splitTypingBlock: Command = chainCommands(
 (state, dispatch, view) => splitListItemKeepMarks(state.schema.nodes.list_item)(state, dispatch, view),
 splitStyledParagraph, newlineInCode, createParagraphNear, liftEmptyBlock, splitBlockKeepMarks,
);
