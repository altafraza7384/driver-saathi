// Audit A-M9: after Razorpay Checkout returns, the mandate may already be
// APPROVED (and the ₹1 verification paid). Any failure from that point on -
// a dropped confirmation call, or a "not verified" answer while the
// provider is still settling - is "verification pending", never "payment
// failed, try again": a retry there invites a duplicate mandate.

/** The message state for the end of a mandate checkout, given whether the
 *  server confirmed the subscription. */
export function mandateOutcome(verified: boolean): "success" | "pending" {
  return verified ? "success" : "pending";
}
