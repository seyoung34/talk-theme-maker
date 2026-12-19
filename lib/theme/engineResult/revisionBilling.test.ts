import { expect, it } from "vitest";
import { readRevisionTargets, revisionBilling } from "./revisionBilling";
it("keeps old engines optional and validates target states", () => {
 expect(readRevisionTargets(undefined)).toBeUndefined();
 expect(readRevisionTargets([{kind:"background",state:"unknown"}])).toBeUndefined();
 expect(revisionBilling(undefined)).toEqual({costUsd:null,refund:false});
});
it("sums measured spend including ignored images and null prices", () => {
 expect(revisionBilling([{kind:"character",state:"succeeded",costUsd:0.02},{kind:"background",state:"ignored",costUsd:0.01},{kind:"partner",state:"failed",costUsd:null}])).toEqual({costUsd:0.03,refund:true});
 expect(revisionBilling([{kind:"background",state:"succeeded",costUsd:null}])).toEqual({costUsd:null,refund:false});
});
it.each(["ignored","failed"])("refunds all %s and preserves provider spend", state => {
 expect(revisionBilling([{kind:"background",state,costUsd:0.03}])).toEqual({costUsd:0.03,refund:true});
});
