import { BigInt, Bytes } from "@graphprotocol/graph-ts";
import {
  PaymentRecorded,
  OracleAttested,
  ClaimResolved,
} from "../../generated/ClaimResolver/ClaimResolver";
import { PaymentRecord, OracleAttestation, Seller } from "../../generated/schema";

export function handlePaymentRecorded(event: PaymentRecorded): void {
  let id     = event.params.paymentHash.toHexString();
  let record = new PaymentRecord(id);

  // Link to Seller entity (may not exist yet if events arrive out-of-order)
  let sellerAddr = event.params.seller.toHexString();
  let seller     = Seller.load(sellerAddr);
  if (!seller) {
    seller = new Seller(sellerAddr);
    seller.passportAddress = event.params.seller;
    seller.stakeAmount     = BigInt.fromI32(0);
    seller.reputation      = 80;
    seller.totalDeliveries = BigInt.fromI32(0);
    seller.totalSlashes    = BigInt.fromI32(0);
    seller.active          = false;
    seller.registeredAt    = event.block.timestamp;
    seller.updatedAt       = event.block.timestamp;
    seller.save();
  }

  record.seller         = sellerAddr;
  record.buyer          = event.params.buyer;
  record.amount         = event.params.amount;
  record.premium        = event.params.premium;
  record.constraintHash = event.params.constraintHash;
  record.deadline       = event.params.deadline;
  record.status         = "Pending";
  record.blockNumber    = event.block.number;
  record.timestamp      = event.block.timestamp;
  record.save();
}

export function handleOracleAttested(event: OracleAttested): void {
  let paymentId = event.params.paymentHash.toHexString();
  let attestId  = event.transaction.hash.toHexString() + "-" + event.logIndex.toString();

  let attest      = new OracleAttestation(attestId);
  attest.payment  = paymentId;
  attest.success  = event.params.success;
  attest.evidence = event.params.evidence;
  attest.blockNumber = event.block.number;
  attest.timestamp   = event.block.timestamp;
  attest.save();

  let record = PaymentRecord.load(paymentId);
  if (record) {
    record.attestation   = attestId;
    record.oracleSuccess = event.params.success;
    record.save();
  }
}

export function handleClaimResolved(event: ClaimResolved): void {
  let id     = event.params.paymentHash.toHexString();
  let record = PaymentRecord.load(id);
  if (!record) return;

  record.status        = event.params.success ? "Resolved" : "Slashed";
  record.oracleSuccess = event.params.success;
  record.save();
}
