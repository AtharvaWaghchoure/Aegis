import { BigInt } from "@graphprotocol/graph-ts";
import {
  InsuranceCreated,
  ClaimPaid,
} from "../../generated/AegisPool/AegisPool";
import { InsuredPayment, ClaimPaidEvent, PoolStat } from "../../generated/schema";

function getOrCreatePoolStat(): PoolStat {
  let stat = PoolStat.load("global");
  if (!stat) {
    stat = new PoolStat("global");
    stat.totalPremiumCollected = BigInt.fromI32(0);
    stat.totalClaimsPaid       = BigInt.fromI32(0);
    stat.totalClaimsCount      = BigInt.fromI32(0);
    stat.poolBalance           = BigInt.fromI32(0);
    stat.updatedAt             = BigInt.fromI32(0);
  }
  return stat;
}

export function handleInsuranceCreated(event: InsuranceCreated): void {
  let id      = event.params.paymentHash.toHexString();
  let payment = new InsuredPayment(id);
  payment.buyer          = event.params.buyer;
  payment.seller         = event.params.seller;
  payment.amount         = event.params.amount;
  payment.premium        = event.params.premium;
  payment.constraintHash = event.params.constraintHash;
  payment.deadline       = event.params.deadline;
  payment.refunded       = false;
  payment.blockNumber    = event.block.number;
  payment.timestamp      = event.block.timestamp;
  payment.save();

  let stat = getOrCreatePoolStat();
  stat.totalPremiumCollected = stat.totalPremiumCollected.plus(event.params.premium);
  stat.updatedAt             = event.block.timestamp;
  stat.save();
}

export function handleClaimPaid(event: ClaimPaid): void {
  let paymentId = event.params.paymentHash.toHexString();
  let payment   = InsuredPayment.load(paymentId);
  if (payment) {
    payment.refunded = true;
    payment.save();
  }

  let claimId = event.transaction.hash.toHexString() + "-" + event.logIndex.toString();
  let claim   = new ClaimPaidEvent(claimId);
  claim.paymentHash = event.params.paymentHash;
  claim.buyer       = event.params.buyer;
  claim.amount      = event.params.amount;
  claim.fromPool    = event.params.fromStash;
  claim.fromStake   = event.params.fromStake;
  claim.blockNumber = event.block.number;
  claim.timestamp   = event.block.timestamp;
  claim.save();

  let stat = getOrCreatePoolStat();
  stat.totalClaimsPaid  = stat.totalClaimsPaid.plus(event.params.amount);
  stat.totalClaimsCount = stat.totalClaimsCount.plus(BigInt.fromI32(1));
  stat.updatedAt        = event.block.timestamp;
  stat.save();
}
