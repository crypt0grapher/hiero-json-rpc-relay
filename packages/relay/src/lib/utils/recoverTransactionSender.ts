// SPDX-License-Identifier: Apache-2.0

import { ethers } from 'ethers';

import constants from '../constants';

const HASH_PREFIX_REGEX = /^0x[0-9a-fA-F]{64}/;

const toWei = (v: unknown): bigint => {
  if (v === null || v === undefined || v === '' || v === constants.EMPTY_HEX) {
    return BigInt(0);
  }
  return BigInt(v as string | number | bigint) * BigInt(constants.TINYBAR_TO_WEIBAR_COEF);
};

export function recoverSenderFromContractResult(contractResult: any, defaultChainId: string | number): string | null {
  try {
    if (
      !contractResult ||
      !contractResult.r ||
      !contractResult.s ||
      contractResult.v == null ||
      typeof contractResult.hash !== 'string' ||
      !HASH_PREFIX_REGEX.test(contractResult.hash)
    ) {
      return null;
    }

    const expectedHash = contractResult.hash.substring(0, 66).toLowerCase();
    const txType = contractResult.type ?? 0;
    const chainId = contractResult.chain_id
      ? typeof contractResult.chain_id === 'string' && contractResult.chain_id.startsWith('0x')
        ? parseInt(contractResult.chain_id, 16)
        : Number(contractResult.chain_id)
      : typeof defaultChainId === 'string' && defaultChainId.startsWith('0x')
        ? parseInt(defaultChainId, 16)
        : Number(defaultChainId);

    const txFields: any = {
      type: txType,
      nonce: contractResult.nonce ?? 0,
      gasLimit: contractResult.gas_limit,
      to:
        contractResult.to && contractResult.to !== constants.EMPTY_HEX ? contractResult.to.substring(0, 42) : undefined,
      value: toWei(contractResult.amount),
      data: contractResult.function_parameters || contractResult.call_data || '0x',
      chainId,
    };

    if (txType === 2) {
      txFields.maxFeePerGas = toWei(contractResult.max_fee_per_gas);
      txFields.maxPriorityFeePerGas = toWei(contractResult.max_priority_fee_per_gas);
    } else {
      txFields.gasPrice = toWei(contractResult.gas_price);
    }

    const tx = ethers.Transaction.from({
      ...txFields,
      signature: {
        r: contractResult.r,
        s: contractResult.s,
        v: contractResult.v,
      },
    });

    if (!tx.hash || tx.hash.toLowerCase() !== expectedHash) {
      return null;
    }

    return tx.from;
  } catch {
    return null;
  }
}
