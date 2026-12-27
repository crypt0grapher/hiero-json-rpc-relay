// SPDX-License-Identifier: Apache-2.0

import { expect } from 'chai';
import { ethers } from 'ethers';

import { recoverSenderFromContractResult } from '../../../src/lib/utils/recoverTransactionSender';

const MAINNET_TYPE0_EXACT_1380_GWEI = {
  hash: '0x621f742ecab52feb4e2ed2069b0b152b100ecc70b57a3f6c53114f8fff901337',
  from: '0x0000000000000000000000000000000000001eba',
  to: '0x5d5d82b6042e2be8c00526d7167582ea2b324498',
  amount: 100000000000000,
  nonce: 11,
  type: 0,
  v: 689,
  r: '0x68e0040b17e62d414c94209b7cb6bb11a517a1cba435ad84a3f4eb70f6b8fbd3',
  s: '0x72128d096e3a486a4db9bb2c8a68cf3cc26a0696badc5bc0d5bbfe8a974d6971',
  chain_id: '0x147',
  gas_price: '0x08a',
  gas_limit: 34242,
  function_parameters: '0x',
};

const MAINNET_TYPE0_TRUNCATED_1356_TO_1350_GWEI = {
  hash: '0xf01e2a21069382c6e829184031a9ad1485de728563bdc86adbe954802fd5e2bd',
  from: '0x0000000000000000000000000000000000001eba',
  to: '0x5d5d82b6042e2be8c00526d7167582ea2b324498',
  amount: 10000000000000,
  nonce: 14,
  type: 0,
  v: 689,
  r: '0x503fdf70a8b340db2a29a62bca213772c32b5aa1ac50ac9234e71aa6541f6c3d',
  s: '0x2521636d56f00ed73650858fdf179326c5c3f1dd6465c323ce92fd2e76c36b3d',
  chain_id: '0x147',
  gas_price: '0x087',
  gas_limit: 34242,
  function_parameters: '0x',
};

const MAINNET_TYPE2_TRUNCATED_NONCE5 = {
  hash: '0x0059e9b32466a7386f55cf90efd713b2e96beb88a477d1063668fcbbde5be7b3',
  from: '0x0000000000000000000000000000000000001eba',
  to: '0x14579243908ee24e035998721ace0fdf395855ac',
  amount: 0,
  nonce: 5,
  type: 2,
  v: 0,
  r: '0xcf6f331b04d5db8e192033a68ee68eb33076eddf981c4c1a79774ecbf278062a',
  s: '0xcb53329a3611a369e3b7373f57828286b23b8784435268d79c8d399622603d',
  chain_id: '0x147',
  gas_price: '0x',
  max_fee_per_gas: '0x091',
  max_priority_fee_per_gas: '0x091',
  gas_limit: 240117,
  function_parameters:
    '0x18cbafe5000000000000000000000000000000000000000000000000000000001a67a4c0000000000000000000000000000000000000000000006aba318e13039f069f7a00000000000000000000000000000000000000000000000000000000000000a0000000000000000000000000ba8a86f19a3fe9d3de317bb981f36b23a6d5b646000000000000000000000000000000000000000000000000000000006b2d1e630000000000000000000000000000000000000000000000000000000000000002000000000000000000000000c8410270bb53f6c99a2efe6ed3686a8630efe22b0000000000000000000000001a0da75adf091a69e7285e596bb27218d77e17a9',
};

describe('recoverSenderFromContractResult', function () {
  it('recovers exact Type-0 signer when tinybar gas_price matches signed tx (0x621f742...)', function () {
    const recovered = recoverSenderFromContractResult(MAINNET_TYPE0_EXACT_1380_GWEI, '0x147');
    expect(recovered).to.equal('0xBA8a86F19a3fe9d3DE317bB981F36B23a6d5b646');
  });

  it('returns null on tinybar-truncated Type-0 gas_price (0xf01e2a21..., 1356->1350 gwei)', function () {
    const recovered = recoverSenderFromContractResult(MAINNET_TYPE0_TRUNCATED_1356_TO_1350_GWEI, '0x147');
    expect(recovered).to.be.null;
  });

  it('returns null on tinybar-truncated Type-2 fee fields (0x0059e9b3...)', function () {
    const recovered = recoverSenderFromContractResult(MAINNET_TYPE2_TRUNCATED_NONCE5, '0x147');
    expect(recovered).to.be.null;
  });

  it('recovers exact Type-2 signer with exact 10-gwei fees and empty-hex 0x priority fee', async function () {
    const wallet = ethers.Wallet.createRandom();
    const raw = await wallet.signTransaction({
      type: 2,
      chainId: 327,
      nonce: 3,
      gasLimit: BigInt(50000),
      maxFeePerGas: BigInt('1130000000000'),
      maxPriorityFeePerGas: BigInt(0),
      to: '0x5d5d82b6042e2be8c00526d7167582ea2b324498',
      value: BigInt('100000000000'),
      data: '0x',
    });
    const parsed = ethers.Transaction.from(raw);

    const recovered = recoverSenderFromContractResult(
      {
        hash: parsed.hash,
        type: 2,
        chain_id: '0x147',
        nonce: 3,
        gas_limit: 50000,
        max_fee_per_gas: '0x71',
        max_priority_fee_per_gas: '0x',
        to: '0x5d5d82b6042e2be8c00526d7167582ea2b324498',
        amount: 10,
        function_parameters: '0x',
        r: parsed.signature!.r,
        s: parsed.signature!.s,
        v: parsed.signature!.yParity,
      },
      '0x147',
    );
    expect(recovered).to.equal(wallet.address);
  });

  it('returns null on Type-2 tx with non-empty accessList omitted by Mirror', async function () {
    const wallet = ethers.Wallet.createRandom();
    const raw = await wallet.signTransaction({
      type: 2,
      chainId: 327,
      nonce: 4,
      gasLimit: BigInt(60000),
      maxFeePerGas: BigInt('1130000000000'),
      maxPriorityFeePerGas: BigInt(0),
      to: '0x5d5d82b6042e2be8c00526d7167582ea2b324498',
      value: BigInt(0),
      data: '0x',
      accessList: [
        {
          address: '0x0000000000000000000000000000000000001010',
          storageKeys: [`0x${'00'.repeat(32)}`],
        },
      ],
    });
    const parsed = ethers.Transaction.from(raw);

    const recovered = recoverSenderFromContractResult(
      {
        hash: parsed.hash,
        type: 2,
        chain_id: '0x147',
        nonce: 4,
        gas_limit: 60000,
        max_fee_per_gas: '0x71',
        max_priority_fee_per_gas: '0x',
        to: '0x5d5d82b6042e2be8c00526d7167582ea2b324498',
        amount: 0,
        function_parameters: '0x',
        r: parsed.signature!.r,
        s: parsed.signature!.s,
        v: parsed.signature!.yParity,
      },
      '0x147',
    );
    expect(recovered).to.be.null;
  });

  it('returns null when contractResult.hash is missing or malformed', function () {
    expect(recoverSenderFromContractResult({ ...MAINNET_TYPE0_EXACT_1380_GWEI, hash: undefined }, '0x147')).to.be.null;
    expect(recoverSenderFromContractResult({ ...MAINNET_TYPE0_EXACT_1380_GWEI, hash: '0x1234' }, '0x147')).to.be.null;
  });

  it('returns null when r, s, or v is missing', function () {
    expect(recoverSenderFromContractResult({ ...MAINNET_TYPE0_EXACT_1380_GWEI, r: null }, '0x147')).to.be.null;
    expect(recoverSenderFromContractResult({ ...MAINNET_TYPE0_EXACT_1380_GWEI, s: null }, '0x147')).to.be.null;
    expect(recoverSenderFromContractResult({ ...MAINNET_TYPE0_EXACT_1380_GWEI, v: null }, '0x147')).to.be.null;
  });

  it('uses defaultChainId when contractResult.chain_id is absent', function () {
    const recovered = recoverSenderFromContractResult(
      { ...MAINNET_TYPE0_EXACT_1380_GWEI, chain_id: undefined },
      '0x147',
    );
    expect(recovered).to.equal('0xBA8a86F19a3fe9d3DE317bB981F36B23a6d5b646');
  });
});
