import { BigInt, Bytes } from "@graphprotocol/graph-ts";
import {
  SellerRegistered,
  StakeSlashed,
  DeliveryRecorded,
} from "../../generated/StakeRegistry/StakeRegistry";
import { Seller, SlashEvent } from "../../generated/schema";

function getOrCreateSeller(address: Bytes, timestamp: BigInt): Seller {
  let id     = address.toHexString();
  let seller = Seller.load(id);
  if (!seller) {
    seller = new Seller(id);
    seller.passportAddress = address;
    seller.stakeAmount     = BigInt.fromI32(0);
    seller.reputation      = 80;
    seller.totalDeliveries = BigInt.fromI32(0);
    seller.totalSlashes    = BigInt.fromI32(0);
    seller.active          = false;
    seller.registeredAt    = timestamp;
    seller.updatedAt       = timestamp;
  }
  return seller;
}

export function handleSellerRegistered(event: SellerRegistered): void {
  let seller = getOrCreateSeller(event.params.seller, event.block.timestamp);
  seller.passportAddress = event.params.passportAddress;
  seller.stakeAmount     = event.params.stake;
  seller.reputation      = 80;
  seller.active          = true;
  seller.registeredAt    = event.block.timestamp;
  seller.updatedAt       = event.block.timestamp;
  seller.save();
}

export function handleStakeSlashed(event: StakeSlashed): void {
  let seller = getOrCreateSeller(event.params.seller, event.block.timestamp);
  seller.totalSlashes = seller.totalSlashes.plus(BigInt.fromI32(1));
  seller.reputation   = event.params.newReputation;
  seller.updatedAt    = event.block.timestamp;
  seller.save();

  let slashId = event.transaction.hash.toHexString() + "-" + event.logIndex.toString();
  let slash   = new SlashEvent(slashId);
  slash.seller      = seller.id;
  slash.amount      = event.params.slashAmount;
  slash.newRep      = event.params.newReputation;
  slash.reason      = event.params.reason;
  slash.blockNumber = event.block.number;
  slash.timestamp   = event.block.timestamp;
  slash.save();
}

export function handleDeliveryRecorded(event: DeliveryRecorded): void {
  let seller = getOrCreateSeller(event.params.seller, event.block.timestamp);
  seller.totalDeliveries = event.params.totalDeliveries;
  seller.reputation      = event.params.newReputation;
  seller.updatedAt       = event.block.timestamp;
  seller.save();
}
