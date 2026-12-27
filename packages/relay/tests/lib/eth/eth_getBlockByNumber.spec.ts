// SPDX-License-Identifier: Apache-2.0

import { fail } from 'assert';
import MockAdapter from 'axios-mock-adapter';
import { expect, use } from 'chai';
import chaiAsPromised from 'chai-as-promised';
import sinon from 'sinon';

import { ASCIIToHex, numberTo0x, prepend0x } from '../../../dist/formatters';
import { CommonService } from '../../../dist/lib/services';
import { predefined } from '../../../src';
import { MirrorNodeClient, SDKClient } from '../../../src/lib/clients';
import type { ICacheClient } from '../../../src/lib/clients/cache/ICacheClient';
import constants from '../../../src/lib/constants';
import { EthImpl } from '../../../src/lib/eth';
import { Block, Transaction } from '../../../src/lib/model';
import HAPIService from '../../../src/lib/services/hapiService/hapiService';
import { RequestDetails } from '../../../src/lib/types';
import RelayAssertions from '../../assertions';
import {
  blockLogsBloom,
  defaultContractResults,
  defaultDetailedContractResults,
  mockWorkersPool,
  withOverriddenEnvsInMochaTest,
} from '../../helpers';
import {
  BLOCK_HASH,
  BLOCK_HASH_PREV_TRIMMED,
  BLOCK_HASH_TRIMMED,
  BLOCK_NOT_FOUND_RES,
  BLOCK_NUMBER,
  BLOCK_NUMBER_HEX,
  BLOCK_NUMBER_WITH_SYN_TXN,
  BLOCK_TIMESTAMP_HEX,
  BLOCK_WITH_SYN_TXN,
  BLOCKS_LIMIT_ORDER_URL,
  BLOCKS_RES,
  CONTRACT_ADDRESS_1,
  CONTRACT_ADDRESS_2,
  CONTRACT_HASH_1,
  CONTRACT_HASH_2,
  CONTRACT_QUERY,
  CONTRACT_RESPONSE_MOCK,
  CONTRACT_RESULTS_LOGS_WITH_FILTER_URL,
  CONTRACT_RESULTS_WITH_FILTER_URL,
  CONTRACT_TIMESTAMP_1,
  CONTRACT_TIMESTAMP_2,
  CONTRACTS_RESULTS_NEXT_URL,
  DEFAULT_BLOCK,
  DEFAULT_BLOCK_RECEIPTS_ROOT_HASH,
  DEFAULT_BLOCKS_RES,
  DEFAULT_CONTRACT_RES_REVERT,
  DEFAULT_ETH_GET_BLOCK_BY_LOGS,
  DEFAULT_LOGS,
  DEFAULT_NETWORK_FEES,
  GAS_USED_1,
  LATEST_BLOCK_QUERY,
  LATEST_BLOCK_RESPONSE,
  LINKS_NEXT_RES,
  LOG_QUERY,
  LOGS_RESPONSE_MOCK,
  MAX_GAS_LIMIT_HEX,
  MAX_GAS_LIMIT2_HEX,
  MOST_RECENT_BLOCK,
  NO_SUCH_BLOCK_EXISTS_RES,
  NOT_FOUND_RES,
} from './eth-config';
import { generateEthTestEnv } from './eth-helpers';

use(chaiAsPromised);

let sdkClientStub: sinon.SinonStubbedInstance<SDKClient>;
let getSdkClientStub: sinon.SinonStub;

describe('@ethGetBlockByNumber using MirrorNode', async function () {
  this.timeout(10000);
  const {
    restMock,
    hapiServiceInstance,
    ethImpl,
    cacheService,
    commonService,
    mirrorNodeInstance,
  }: {
    restMock: MockAdapter;
    hapiServiceInstance: HAPIService;
    ethImpl: EthImpl;
    cacheService: ICacheClient;
    commonService: CommonService;
    mirrorNodeInstance: MirrorNodeClient;
  } = generateEthTestEnv(true);
  const results = defaultContractResults.results;
  const TOTAL_GAS_USED = numberTo0x(results[0].gas_used + results[1].gas_used);

  const requestDetails = new RequestDetails({ requestId: 'eth_getBlockByNumberTest', ipAddress: '0.0.0.0' });

  const veriftAggregatedInfo = (result) => {
    // verify aggregated info
    expect(result).to.exist;
    expect(result).to.not.be.null;
    expect(result.hash).equal(BLOCK_HASH_TRIMMED);
    expect(result.number).equal(BLOCK_NUMBER_HEX);
    expect(result.parentHash).equal(BLOCK_HASH_PREV_TRIMMED);
    expect(result.timestamp).equal(BLOCK_TIMESTAMP_HEX);
  };

  function verifyTransactions(transactions: Array<Transaction>) {
    expect(transactions.length).equal(2);
    expect(transactions[0].hash).equal(CONTRACT_HASH_1);
    expect(transactions[0].gas).equal(MAX_GAS_LIMIT_HEX);
    expect(transactions[1].hash).equal(CONTRACT_HASH_2);
    expect(transactions[1].gas).equal(MAX_GAS_LIMIT2_HEX);
  }

  before(async () => {
    await mockWorkersPool(mirrorNodeInstance, commonService, cacheService);
  });

  this.beforeEach(async () => {
    // reset cache and restMock
    await cacheService.clear(requestDetails);
    restMock.reset();
    restMock.resetHandlers();

    sdkClientStub = sinon.createStubInstance(SDKClient);
    getSdkClientStub = sinon.stub(hapiServiceInstance, 'getSDKClient').returns(sdkClientStub);
    const modifiedNetworkFees = structuredClone(DEFAULT_NETWORK_FEES);
    modifiedNetworkFees.fees[2].gas *= 100;
    restMock.onGet('network/fees').reply(200, JSON.stringify(modifiedNetworkFees));
    restMock.onGet(/network\/fees\?timestamp=\d+/).reply(200, JSON.stringify(modifiedNetworkFees));
    restMock.onGet(`accounts/${defaultContractResults.results[0].from}?transactions=false`).reply(200);
    restMock.onGet(`accounts/${defaultContractResults.results[1].from}?transactions=false`).reply(200);
    restMock.onGet(`accounts/${defaultContractResults.results[0].to}?transactions=false`).reply(200);
    restMock.onGet(`accounts/${defaultContractResults.results[1].to}?transactions=false`).reply(200);
    restMock.onGet(`contracts/${defaultContractResults.results[0].from}`).reply(404, JSON.stringify(NOT_FOUND_RES));
    restMock.onGet(`contracts/${defaultContractResults.results[1].from}`).reply(404, JSON.stringify(NOT_FOUND_RES));
    restMock.onGet(`contracts/${defaultContractResults.results[0].to}`).reply(200);
    restMock.onGet(`contracts/${defaultContractResults.results[1].to}`).reply(200);
    restMock.onGet(`tokens/${defaultContractResults.results[0].contract_id}`).reply(200);
    restMock.onGet(`tokens/${defaultContractResults.results[1].contract_id}`).reply(200);
  });

  this.afterEach(() => {
    getSdkClientStub.restore();
  });

  it('"eth_blockNumber" should return the latest block number', async function () {
    restMock.onGet(BLOCKS_LIMIT_ORDER_URL).reply(200, JSON.stringify(DEFAULT_BLOCKS_RES));
    const blockNumber = await ethImpl.blockNumber(requestDetails);
    expect(blockNumber).to.be.eq(blockNumber);
  });

  it('"eth_blockNumber" should throw an error if no blocks are found', async function () {
    restMock.onGet(BLOCKS_LIMIT_ORDER_URL).reply(404, JSON.stringify(BLOCK_NOT_FOUND_RES));
    const error = predefined.COULD_NOT_RETRIEVE_LATEST_BLOCK;
    await RelayAssertions.assertRejection(error, ethImpl.blockNumber, true, ethImpl, [requestDetails]);
  });

  it('"eth_blockNumber" return the latest block number on second try', async function () {
    restMock
      .onGet(BLOCKS_LIMIT_ORDER_URL)
      .replyOnce(404, JSON.stringify(BLOCK_NOT_FOUND_RES))
      .onGet(BLOCKS_LIMIT_ORDER_URL)
      .replyOnce(200, JSON.stringify(DEFAULT_BLOCKS_RES));

    try {
      await ethImpl.blockNumber(requestDetails);
      // eslint-disable-next-line no-empty
    } catch {}
    const blockNumber = await ethImpl.blockNumber(requestDetails);

    expect(blockNumber).to.be.eq(blockNumber);
  });

  it('"eth_blockNumber" should throw an error if no blocks are found after third try', async function () {
    restMock.onGet(BLOCKS_LIMIT_ORDER_URL).reply(404, JSON.stringify(BLOCK_NOT_FOUND_RES));

    await RelayAssertions.assertRejection(
      predefined.COULD_NOT_RETRIEVE_LATEST_BLOCK,
      ethImpl.blockNumber,
      true,
      ethImpl,
      [requestDetails],
    );
  });

  describe('with match', async function () {
    beforeEach(function () {
      // mirror node request mocks
      restMock.onGet(`blocks/${BLOCK_NUMBER}`).reply(200, JSON.stringify(DEFAULT_BLOCK));
      restMock.onGet(`blocks/${BLOCK_HASH}`).reply(200, JSON.stringify(DEFAULT_BLOCK));
      restMock.onGet(BLOCKS_LIMIT_ORDER_URL).reply(200, JSON.stringify(MOST_RECENT_BLOCK));
      restMock.onGet(CONTRACT_RESULTS_LOGS_WITH_FILTER_URL).reply(200, JSON.stringify(DEFAULT_ETH_GET_BLOCK_BY_LOGS));
    });

    it('eth_getBlockByNumber with match', async function () {
      restMock.onGet(CONTRACT_RESULTS_WITH_FILTER_URL).reply(200, JSON.stringify(defaultContractResults));

      const result = await ethImpl.getBlockByNumber(numberTo0x(BLOCK_NUMBER), false, requestDetails);

      RelayAssertions.assertBlock(result, {
        hash: BLOCK_HASH_TRIMMED,
        gasUsed: TOTAL_GAS_USED,
        number: BLOCK_NUMBER_HEX,
        parentHash: BLOCK_HASH_PREV_TRIMMED,
        timestamp: BLOCK_TIMESTAMP_HEX,
        transactions: [CONTRACT_HASH_1, CONTRACT_HASH_2],
        receiptsRoot: DEFAULT_BLOCK_RECEIPTS_ROOT_HASH,
      });
    });

    it('eth_getBlockByNumber with match and duplicated transactions', async function () {
      restMock.onGet(CONTRACT_RESULTS_WITH_FILTER_URL).reply(
        200,
        JSON.stringify({
          results: [...defaultContractResults.results, ...defaultContractResults.results],
        }),
      );

      const res = await ethImpl.getBlockByNumber(numberTo0x(BLOCK_NUMBER), false, requestDetails);
      RelayAssertions.assertBlock(res, {
        transactions: [CONTRACT_HASH_1, CONTRACT_HASH_2],
        hash: BLOCK_HASH_TRIMMED,
        number: BLOCK_NUMBER_HEX,
        timestamp: BLOCK_TIMESTAMP_HEX,
        parentHash: BLOCK_HASH_PREV_TRIMMED,
        gasUsed: TOTAL_GAS_USED,
      });
    });

    it('eth_getBlockByNumber with match and valid logsBloom field', async function () {
      restMock.onGet(`blocks/${BLOCK_NUMBER}`).reply(
        200,
        JSON.stringify({
          ...DEFAULT_BLOCK,
          logs_bloom: blockLogsBloom,
        }),
      );
      restMock.onGet(CONTRACT_RESULTS_WITH_FILTER_URL).reply(200, JSON.stringify(defaultContractResults));

      const result = await ethImpl.getBlockByNumber(numberTo0x(BLOCK_NUMBER), false, requestDetails);

      RelayAssertions.assertBlock(result, {
        hash: BLOCK_HASH_TRIMMED,
        gasUsed: TOTAL_GAS_USED,
        number: BLOCK_NUMBER_HEX,
        parentHash: BLOCK_HASH_PREV_TRIMMED,
        timestamp: BLOCK_TIMESTAMP_HEX,
        transactions: [CONTRACT_HASH_1, CONTRACT_HASH_2],
        receiptsRoot: DEFAULT_BLOCK_RECEIPTS_ROOT_HASH,
      });

      expect(result?.logsBloom).equal(blockLogsBloom);
    });

    it('eth_getBlockByNumber with match and details and transactions with same hash but different fields', async function () {
      restMock.onGet(CONTRACT_RESULTS_WITH_FILTER_URL).reply(
        200,
        JSON.stringify({
          results: [
            ...defaultContractResults.results,
            {
              ...defaultContractResults.results[0],
              transaction_index: defaultContractResults.results[0].transaction_index + 1,
            },
          ],
        }),
      );

      const result = await ethImpl.getBlockByNumber(numberTo0x(BLOCK_NUMBER), true, requestDetails);

      if (result) {
        // verify aggregated info
        veriftAggregatedInfo(result);
        expect(result.gasUsed).equal(TOTAL_GAS_USED);
        verifyTransactions(result.transactions as Array<Transaction>);

        // verify expected constants
        RelayAssertions.verifyBlockConstants(result);
        expect(result.receiptsRoot).to.equal('0x7b55577cb1c1e4851c621ba93668ee7ba08c9e19aeb2a81af8261c335ba4e929');
      }
    });

    it('eth_getBlockByNumber with match paginated', async function () {
      restMock.onGet(CONTRACT_RESULTS_WITH_FILTER_URL).reply(200, JSON.stringify(LINKS_NEXT_RES));
      restMock.onGet(CONTRACTS_RESULTS_NEXT_URL).reply(200, JSON.stringify(defaultContractResults));
      const result = await ethImpl.getBlockByNumber(numberTo0x(BLOCK_NUMBER), false, requestDetails);

      RelayAssertions.assertBlock(result, {
        hash: BLOCK_HASH_TRIMMED,
        gasUsed: TOTAL_GAS_USED,
        number: BLOCK_NUMBER_HEX,
        parentHash: BLOCK_HASH_PREV_TRIMMED,
        timestamp: BLOCK_TIMESTAMP_HEX,
        transactions: [CONTRACT_HASH_1, CONTRACT_HASH_2],
        receiptsRoot: DEFAULT_BLOCK_RECEIPTS_ROOT_HASH,
      });
    });

    it('eth_getBlockByNumber should return cached result', async function () {
      restMock.onGet(CONTRACT_RESULTS_WITH_FILTER_URL).reply(200, JSON.stringify(defaultContractResults));
      const resBeforeCache = await ethImpl.getBlockByNumber(numberTo0x(BLOCK_NUMBER), false, requestDetails);

      restMock.onGet(`blocks/${BLOCK_NUMBER}`).reply(404);
      const resAfterCache = await ethImpl.getBlockByNumber(numberTo0x(BLOCK_NUMBER), false, requestDetails);

      expect(resBeforeCache).to.eq(resAfterCache);
    });

    it('eth_getBlockByHash with match', async function () {
      restMock.onGet(CONTRACT_RESULTS_WITH_FILTER_URL).reply(200, JSON.stringify(defaultContractResults));

      const result = await ethImpl.getBlockByHash(BLOCK_HASH, false, requestDetails);
      RelayAssertions.assertBlock(result, {
        hash: BLOCK_HASH_TRIMMED,
        gasUsed: TOTAL_GAS_USED,
        number: BLOCK_NUMBER_HEX,
        parentHash: BLOCK_HASH_PREV_TRIMMED,
        timestamp: BLOCK_TIMESTAMP_HEX,
        transactions: [CONTRACT_HASH_1, CONTRACT_HASH_2],
      });
    });

    it('eth_getBlockByHash with match paginated', async function () {
      restMock.onGet(CONTRACT_RESULTS_WITH_FILTER_URL).reply(200, JSON.stringify(LINKS_NEXT_RES));
      restMock.onGet(CONTRACTS_RESULTS_NEXT_URL).reply(200, JSON.stringify(defaultContractResults));

      const result = await ethImpl.getBlockByHash(BLOCK_HASH, false, requestDetails);
      const toMatch = {
        hash: BLOCK_HASH_TRIMMED,
        gasUsed: TOTAL_GAS_USED,
        number: BLOCK_NUMBER_HEX,
        parentHash: BLOCK_HASH_PREV_TRIMMED,
        timestamp: BLOCK_TIMESTAMP_HEX,
        transactions: [CONTRACT_HASH_1, CONTRACT_HASH_2],
      };
      RelayAssertions.assertBlock(result, toMatch);
    });
  });

  it('eth_getBlockByNumber with zero transactions', async function () {
    // mirror node request mocks
    restMock.onGet(`blocks/${BLOCK_NUMBER}`).reply(200, JSON.stringify({ ...DEFAULT_BLOCK, gas_used: 0 }));
    restMock.onGet(BLOCKS_LIMIT_ORDER_URL).reply(200, JSON.stringify(MOST_RECENT_BLOCK));
    restMock.onGet(CONTRACT_RESULTS_WITH_FILTER_URL).reply(200, JSON.stringify({ results: [] }));
    restMock.onGet(CONTRACT_RESULTS_LOGS_WITH_FILTER_URL).reply(200, JSON.stringify({ logs: [] }));
    const result = await ethImpl.getBlockByNumber(numberTo0x(BLOCK_NUMBER), false, requestDetails);
    if (result) {
      // verify aggregated info
      veriftAggregatedInfo(result);
      expect(result.gasUsed).equal('0x0');
      expect(result.transactions.length).equal(0);
      expect(result.transactionsRoot).equal(constants.DEFAULT_ROOT_HASH);

      // verify expected constants
      RelayAssertions.verifyBlockConstants(result);
    }
  });

  it('eth_getBlockByNumber with match and details', async function () {
    // mirror node request mocks
    restMock.onGet(`blocks/${BLOCK_NUMBER}`).reply(200, JSON.stringify(DEFAULT_BLOCK));
    restMock.onGet(BLOCKS_LIMIT_ORDER_URL).reply(200, JSON.stringify(MOST_RECENT_BLOCK));
    restMock.onGet(CONTRACT_RESULTS_WITH_FILTER_URL).reply(200, JSON.stringify(defaultContractResults));
    restMock.onGet(CONTRACT_RESULTS_LOGS_WITH_FILTER_URL).reply(200, JSON.stringify(DEFAULT_ETH_GET_BLOCK_BY_LOGS));
    const result = await ethImpl.getBlockByNumber(numberTo0x(BLOCK_NUMBER), true, requestDetails);
    if (result) {
      veriftAggregatedInfo(result);
      expect(result.gasUsed).equal(TOTAL_GAS_USED);
      verifyTransactions(result.transactions as Array<Transaction>);

      // verify expected constants
      RelayAssertions.verifyBlockConstants(result);
      expect(result.receiptsRoot).to.equal(DEFAULT_BLOCK_RECEIPTS_ROOT_HASH);
    }
  });

  it('eth_getBlockByNumber with match and details and synthetic transactions', async function () {
    // mirror node request mocks
    restMock.onGet(`blocks/${BLOCK_NUMBER_WITH_SYN_TXN}`).reply(200, JSON.stringify(BLOCK_WITH_SYN_TXN));

    restMock.onGet(LATEST_BLOCK_QUERY).reply(200, JSON.stringify(LATEST_BLOCK_RESPONSE));
    restMock.onGet(CONTRACT_QUERY).reply(200, JSON.stringify(CONTRACT_RESPONSE_MOCK));
    restMock.onGet(LOG_QUERY).reply(200, JSON.stringify(LOGS_RESPONSE_MOCK));

    const result = await ethImpl.getBlockByNumber(numberTo0x(BLOCK_NUMBER_WITH_SYN_TXN), true, requestDetails);
    if (result) {
      result.transactions.forEach((tx) => {
        expect(tx.maxFeePerGas).to.not.exist;
        expect(tx.maxPriorityFeePerGas).to.not.exist;
        expect(tx.type).to.be.eq(constants.ZERO_HEX);
      });
    } else {
      fail('Result is null');
    }
  });

  it('eth_getBlockByNumber with match and details paginated', async function () {
    // mirror node request mocks
    restMock.onGet(`blocks/${BLOCK_NUMBER}`).reply(200, JSON.stringify(DEFAULT_BLOCK));
    restMock.onGet(BLOCKS_LIMIT_ORDER_URL).reply(200, JSON.stringify(MOST_RECENT_BLOCK));
    restMock.onGet(CONTRACT_RESULTS_WITH_FILTER_URL).reply(200, JSON.stringify(LINKS_NEXT_RES));
    restMock.onGet(CONTRACTS_RESULTS_NEXT_URL).reply(200, JSON.stringify(defaultContractResults));
    restMock.onGet(CONTRACT_RESULTS_LOGS_WITH_FILTER_URL).reply(200, JSON.stringify(DEFAULT_ETH_GET_BLOCK_BY_LOGS));
    const result = await ethImpl.getBlockByNumber(numberTo0x(BLOCK_NUMBER), true, requestDetails);
    if (result) {
      // verify aggregated info
      veriftAggregatedInfo(result);
      expect(result.gasUsed).equal(TOTAL_GAS_USED);
      verifyTransactions(result.transactions as Array<Transaction>);

      // verify expected constants
      RelayAssertions.verifyBlockConstants(result);
      expect(result.receiptsRoot).to.equal(DEFAULT_BLOCK_RECEIPTS_ROOT_HASH);
    }
  });

  it('eth_getBlockByNumber with block match and contract revert', async function () {
    // mirror node request mocks
    restMock.onGet(`blocks/${BLOCK_NUMBER}`).reply(200, JSON.stringify({ ...DEFAULT_BLOCK, gas_used: GAS_USED_1 }));
    restMock.onGet(BLOCKS_LIMIT_ORDER_URL).reply(200, JSON.stringify(MOST_RECENT_BLOCK));
    restMock.onGet(CONTRACT_RESULTS_WITH_FILTER_URL).reply(200, JSON.stringify(DEFAULT_CONTRACT_RES_REVERT));
    restMock.onGet(CONTRACT_RESULTS_LOGS_WITH_FILTER_URL).reply(200, JSON.stringify({ logs: [] }));
    const result = await ethImpl.getBlockByNumber(numberTo0x(BLOCK_NUMBER), true, requestDetails);
    if (result) {
      veriftAggregatedInfo(result);
      expect(result.gasUsed).equal(numberTo0x(GAS_USED_1));
      expect(result.transactions.length).equal(1);

      // verify expected constants
      RelayAssertions.verifyBlockConstants(result);
    }
  });

  it('eth_getBlockByNumber with no match', async function () {
    restMock.onGet(`blocks/${BLOCK_NUMBER}`).reply(404, JSON.stringify(NO_SUCH_BLOCK_EXISTS_RES));
    restMock.onGet(BLOCKS_LIMIT_ORDER_URL).reply(200, JSON.stringify(MOST_RECENT_BLOCK));

    const result = await ethImpl.getBlockByNumber(BLOCK_NUMBER.toString(), false, requestDetails);
    expect(result).to.equal(null);
  });

  describe('eth_getBlockByNumber with tag', async function () {
    // 3 block/results/logs + 2 txs * (1 accounts/from fallback for mismatched-hash mock fixtures + 3 to lookups)
    const TOTAL_GET_CALLS_EXECUTED = 11;
    function confirmResult(result: Block | null) {
      expect(result).to.exist;
      expect(result).to.not.be.null;

      if (result) {
        expect(result.number).equal(BLOCK_NUMBER_HEX);
      }
    }

    beforeEach(() => {
      restMock.resetHistory();
      restMock.onGet(CONTRACT_RESULTS_LOGS_WITH_FILTER_URL).reply(200, JSON.stringify(DEFAULT_ETH_GET_BLOCK_BY_LOGS));
      for (const result of defaultContractResults.results) {
        restMock.onGet(`contracts/${result.to}/results/${result.timestamp}`).reply(404, JSON.stringify(NOT_FOUND_RES));
      }
      restMock.onGet(CONTRACT_RESULTS_WITH_FILTER_URL).reply(200, JSON.stringify(defaultContractResults));
      restMock.onGet(BLOCKS_LIMIT_ORDER_URL).reply(200, JSON.stringify(DEFAULT_BLOCKS_RES));
    });

    it('eth_getBlockByNumber with latest tag', async function () {
      const result = await ethImpl.getBlockByNumber('latest', false, requestDetails);
      // check that we only made the expected number of requests with the expected urls
      expect(restMock.history.get.length).equal(TOTAL_GET_CALLS_EXECUTED);
      expect(restMock.history.get[0].url).equal(BLOCKS_LIMIT_ORDER_URL);
      expect(restMock.history.get[1].url).equal(
        'contracts/results?timestamp=gte:1651560386.060890949&timestamp=lte:1651560389.060890949&limit=100&order=asc',
      );
      expect(restMock.history.get[2].url).equal(
        'contracts/results/logs?timestamp=gte:1651560386.060890949&timestamp=lte:1651560389.060890949&limit=100&order=asc',
      );
      confirmResult(result);
    });

    it('eth_getBlockByNumber with latest tag paginated', async function () {
      restMock.onGet(CONTRACT_RESULTS_WITH_FILTER_URL).reply(200, JSON.stringify(LINKS_NEXT_RES));
      restMock.onGet(CONTRACTS_RESULTS_NEXT_URL).reply(200, JSON.stringify(defaultContractResults));

      const result = await ethImpl.getBlockByNumber('latest', false, requestDetails);
      confirmResult(result);
    });

    it('eth_getBlockByNumber with pending tag', async function () {
      const result = await ethImpl.getBlockByNumber('pending', false, requestDetails);
      confirmResult(result);
    });

    it('eth_getBlockByNumber with earliest tag', async function () {
      restMock.onGet(`blocks/0`).reply(200, JSON.stringify(DEFAULT_BLOCK));

      const result = await ethImpl.getBlockByNumber('earliest', false, requestDetails);
      confirmResult(result);
    });

    it('eth_getBlockByNumber with finalized tag', async function () {
      const result = await ethImpl.getBlockByNumber('finalized', false, requestDetails);
      // check that we only made the expected number of requests with the expected urls
      expect(restMock.history.get.length).equal(TOTAL_GET_CALLS_EXECUTED);
      expect(restMock.history.get[0].url).equal(BLOCKS_LIMIT_ORDER_URL);
      expect(restMock.history.get[1].url).equal(
        'contracts/results?timestamp=gte:1651560386.060890949&timestamp=lte:1651560389.060890949&limit=100&order=asc',
      );
      expect(restMock.history.get[2].url).equal(
        'contracts/results/logs?timestamp=gte:1651560386.060890949&timestamp=lte:1651560389.060890949&limit=100&order=asc',
      );
      confirmResult(result);
    });

    it('eth_getBlockByNumber with safe tag', async function () {
      const result = await ethImpl.getBlockByNumber('safe', false, requestDetails);
      // check that we only made the expected number of requests with the expected urls
      expect(restMock.history.get.length).equal(TOTAL_GET_CALLS_EXECUTED);
      expect(restMock.history.get[0].url).equal(BLOCKS_LIMIT_ORDER_URL);
      expect(restMock.history.get[1].url).equal(
        'contracts/results?timestamp=gte:1651560386.060890949&timestamp=lte:1651560389.060890949&limit=100&order=asc',
      );
      expect(restMock.history.get[2].url).equal(
        'contracts/results/logs?timestamp=gte:1651560386.060890949&timestamp=lte:1651560389.060890949&limit=100&order=asc',
      );
      confirmResult(result);
    });

    it('eth_getBlockByNumber with hex number tag', async function () {
      restMock.onGet(`blocks/3735929054`).reply(200, JSON.stringify(DEFAULT_BLOCK));
      restMock.onGet(BLOCKS_LIMIT_ORDER_URL).reply(200, JSON.stringify(BLOCKS_RES));

      const result = await ethImpl.getBlockByNumber('0xdeadc0de', false, requestDetails);
      confirmResult(result);
    });
  });

  withOverriddenEnvsInMochaTest({ ETH_GET_TRANSACTION_COUNT_MAX_BLOCK_RANGE: 1 }, () => {
    it('eth_getBlockByNumber with greater number of transactions than the ETH_GET_TRANSACTION_COUNT_MAX_BLOCK_RANGE', async function () {
      // mirror node request mocks
      restMock.onGet(`blocks/${BLOCK_NUMBER}`).reply(200, JSON.stringify(DEFAULT_BLOCK));
      restMock.onGet(BLOCKS_LIMIT_ORDER_URL).reply(200, JSON.stringify(MOST_RECENT_BLOCK));
      restMock.onGet(CONTRACT_RESULTS_WITH_FILTER_URL).reply(200, JSON.stringify(defaultContractResults));
      restMock
        .onGet(`contracts/${CONTRACT_ADDRESS_1}/results/${CONTRACT_TIMESTAMP_1}`)
        .reply(200, JSON.stringify(defaultDetailedContractResults));
      restMock
        .onGet(`contracts/${CONTRACT_ADDRESS_2}/results/${CONTRACT_TIMESTAMP_2}`)
        .reply(200, JSON.stringify(defaultDetailedContractResults));
      restMock.onGet(CONTRACT_RESULTS_LOGS_WITH_FILTER_URL).reply(200, JSON.stringify(DEFAULT_ETH_GET_BLOCK_BY_LOGS));

      const args = [numberTo0x(BLOCK_NUMBER), true, requestDetails];

      await RelayAssertions.assertRejection(
        predefined.MAX_BLOCK_SIZE(77),
        ethImpl.getBlockByNumber,
        true,
        ethImpl,
        args,
      );
    });
  });

  [false, true].forEach((showDetails) => {
    ['WRONG_NONCE', 'INVALID_ACCOUNT_ID'].forEach((status) => {
      it(`eth_getBlockByNumber should skip ${status} transactions when showDetails = ${showDetails}`, async () => {
        // mirror node request mocks
        restMock.onGet(`blocks/${BLOCK_NUMBER}`).reply(200, JSON.stringify(DEFAULT_BLOCK));
        restMock.onGet(BLOCKS_LIMIT_ORDER_URL).reply(200, JSON.stringify(MOST_RECENT_BLOCK));
        restMock.onGet(CONTRACT_RESULTS_WITH_FILTER_URL).reply(
          200,
          JSON.stringify({
            results: [
              ...defaultContractResults.results,
              {
                ...defaultContractResults.results[0],
                result: status,
                hash: '0xf84b9a38205131431901ca6a945046369f5be81bb579167458d4992427d03bb1',
              },
              {
                ...defaultContractResults.results[0],
                error_message: prepend0x(ASCIIToHex(status)),
                hash: '0x9c8d9d99e033c56bec1669a0ea68887b7df69ec1bac55899150b6ed5bc3f4b79',
              },
            ],
          }),
        );
        restMock.onGet(CONTRACT_RESULTS_LOGS_WITH_FILTER_URL).reply(200, JSON.stringify(DEFAULT_ETH_GET_BLOCK_BY_LOGS));

        const result = await ethImpl.getBlockByNumber(numberTo0x(BLOCK_NUMBER), showDetails, requestDetails);

        RelayAssertions.assertBlock(
          result,
          {
            hash: BLOCK_HASH_TRIMMED,
            gasUsed: TOTAL_GAS_USED,
            number: BLOCK_NUMBER_HEX,
            parentHash: BLOCK_HASH_PREV_TRIMMED,
            timestamp: BLOCK_TIMESTAMP_HEX,
            // should not include the transaction with wrong nonce or invalid account id
            transactions: [CONTRACT_HASH_1, CONTRACT_HASH_2],
            receiptsRoot: DEFAULT_BLOCK_RECEIPTS_ROOT_HASH,
          },
          showDetails,
        );
      });
    });
  });

  it('eth_getBlockByNumber should throw an error if nullable entities found in logs', async function () {
    // mirror node request mocks
    restMock.onGet(`blocks/${BLOCK_HASH}`).reply(200, JSON.stringify(DEFAULT_BLOCK));
    restMock.onGet(CONTRACT_RESULTS_WITH_FILTER_URL).reply(200, JSON.stringify(defaultContractResults));
    restMock.onGet('network/fees').reply(200, JSON.stringify(DEFAULT_NETWORK_FEES));
    restMock.onGet(/network\/fees\?timestamp=\d+/).reply(200, JSON.stringify(DEFAULT_NETWORK_FEES));

    const nullEntitiedLogs = [
      {
        logs: [{ ...DEFAULT_LOGS.logs[0], block_number: null }],
      },
      {
        logs: [{ ...DEFAULT_LOGS.logs[0], index: null }],
      },
      {
        logs: [{ ...DEFAULT_LOGS.logs[0], block_hash: '0x' }],
      },
    ];

    for (const logEntry of nullEntitiedLogs) {
      try {
        restMock.onGet(CONTRACT_RESULTS_LOGS_WITH_FILTER_URL).reply(200, JSON.stringify(logEntry));

        await ethImpl.getBlockByNumber(BLOCK_HASH, false, requestDetails);
        expect.fail('should have thrown an error');
      } catch (error) {
        expect(error).to.exist;
        const predefinedError = predefined.DEPENDENT_SERVICE_IMMATURE_RECORDS;
        expect(error.code).to.equal(predefinedError.code);
        expect(error.message).to.equal(predefinedError.message);
      }
    }
  });

  describe('genesis block gas price fallback', function () {
    const GENESIS_TIMESTAMP_FROM = '1000000000.000000000';
    const GENESIS_TIMESTAMP_TO = '1000000001.000000000';
    const GENESIS_TIMESTAMP_SEC = '1000000000';
    const GENESIS_BLOCK = {
      ...DEFAULT_BLOCK,
      number: 0,
      count: 0,
      gas_used: 0,
      timestamp: {
        from: GENESIS_TIMESTAMP_FROM,
        to: GENESIS_TIMESTAMP_TO,
      },
    };
    const GENESIS_CONTRACT_RESULTS_URL = `contracts/results?timestamp=gte:${GENESIS_TIMESTAMP_FROM}&timestamp=lte:${GENESIS_TIMESTAMP_TO}&limit=100&order=asc`;
    const GENESIS_LOGS_URL = `contracts/results/logs?timestamp=gte:${GENESIS_TIMESTAMP_FROM}&timestamp=lte:${GENESIS_TIMESTAMP_TO}&limit=100&order=asc`;

    it('eth_getBlockByNumber(0x0) falls back to current gas price when genesis timestamp has no fees', async function () {
      // Reset all mocks so parent beforeEach regex doesn't supply valid fees for genesis timestamp
      restMock.reset();
      restMock.resetHandlers();

      // Block 0 exists but has no fee schedule at genesis timestamp
      restMock.onGet('blocks/0').reply(200, JSON.stringify(GENESIS_BLOCK));
      restMock.onGet(BLOCKS_LIMIT_ORDER_URL).reply(200, JSON.stringify(MOST_RECENT_BLOCK));
      restMock.onGet(GENESIS_CONTRACT_RESULTS_URL).reply(200, JSON.stringify({ results: [] }));
      restMock.onGet(GENESIS_LOGS_URL).reply(200, JSON.stringify({ logs: [] }));

      // Genesis timestamp fee lookup fails (no EthereumTransaction fee at that timestamp)
      restMock.onGet(`network/fees?timestamp=${GENESIS_TIMESTAMP_SEC}`).reply(200, JSON.stringify({ fees: [] }));

      // Current fee lookup (no timestamp) succeeds with valid EthereumTransaction fee
      const modifiedNetworkFees = structuredClone(DEFAULT_NETWORK_FEES);
      modifiedNetworkFees.fees[2].gas *= 100;
      restMock.onGet('network/fees').reply(200, JSON.stringify(modifiedNetworkFees));

      const result = await ethImpl.getBlockByNumber('0x0', false, requestDetails);

      expect(result).to.exist;
      expect(result).to.not.be.null;
      expect(result!.number).to.equal('0x0');
    });

    it('eth_getBlockByNumber succeeds for non-genesis block with network fees available', async function () {
      // baseFeePerGas is always zero on Hedera/Goliath (HIP-415).
      const NON_GENESIS_BLOCK_NUM = 5;
      const NON_GENESIS_TS_FROM = '1651560500.000000000';
      const NON_GENESIS_TS_TO = '1651560501.000000000';
      const NON_GENESIS_BLOCK = {
        ...DEFAULT_BLOCK,
        number: NON_GENESIS_BLOCK_NUM,
        count: 0,
        gas_used: 0,
        timestamp: {
          from: NON_GENESIS_TS_FROM,
          to: NON_GENESIS_TS_TO,
        },
      };
      const NON_GENESIS_CR_URL = `contracts/results?timestamp=gte:${NON_GENESIS_TS_FROM}&timestamp=lte:${NON_GENESIS_TS_TO}&limit=100&order=asc`;
      const NON_GENESIS_LOGS_URL = `contracts/results/logs?timestamp=gte:${NON_GENESIS_TS_FROM}&timestamp=lte:${NON_GENESIS_TS_TO}&limit=100&order=asc`;

      restMock.reset();
      restMock.resetHandlers();

      restMock.onGet(`blocks/${NON_GENESIS_BLOCK_NUM}`).reply(200, JSON.stringify(NON_GENESIS_BLOCK));
      restMock.onGet(BLOCKS_LIMIT_ORDER_URL).reply(200, JSON.stringify(MOST_RECENT_BLOCK));
      restMock.onGet(NON_GENESIS_CR_URL).reply(200, JSON.stringify({ results: [] }));
      restMock.onGet(NON_GENESIS_LOGS_URL).reply(200, JSON.stringify({ logs: [] }));
      const result = await ethImpl.getBlockByNumber(numberTo0x(NON_GENESIS_BLOCK_NUM), false, requestDetails);
      expect(result).to.exist;
      expect(result).to.not.be.null;
      expect(result!.number).to.equal(numberTo0x(NON_GENESIS_BLOCK_NUM));
      expect(result!.baseFeePerGas).to.equal(constants.ZERO_HEX);
    });
  });

  it('falls back to Mirror resolveEvmAddress in full block transactions when ecrecover hash mismatches', async function () {
    const truncatedTxHash = '0xf01e2a21069382c6e829184031a9ad1485de728563bdc86adbe954802fd5e2bd';
    const longZeroFrom = '0x0000000000000000000000000000000000001eba';
    const trueSender = '0xba8a86f19a3fe9d3de317bb981f36b23a6d5b646';
    const custodyTo = '0x5d5d82b6042e2be8c00526d7167582ea2b324498';

    restMock.onGet(`blocks/${BLOCK_NUMBER}`).reply(200, JSON.stringify(DEFAULT_BLOCK));
    restMock.onGet(BLOCKS_LIMIT_ORDER_URL).reply(200, JSON.stringify(MOST_RECENT_BLOCK));
    restMock.onGet(CONTRACT_RESULTS_LOGS_WITH_FILTER_URL).reply(200, JSON.stringify({ logs: [] }));
    restMock.onGet(CONTRACT_RESULTS_WITH_FILTER_URL).reply(
      200,
      JSON.stringify({
        results: [
          {
            ...results[0],
            hash: truncatedTxHash,
            from: longZeroFrom,
            to: custodyTo,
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
          },
        ],
        links: { next: null },
      }),
    );
    restMock
      .onGet(`accounts/${longZeroFrom}?transactions=false`)
      .reply(200, JSON.stringify({ evm_address: trueSender }));
    restMock.onGet(`accounts/${custodyTo}?transactions=false`).reply(200, JSON.stringify({ evm_address: custodyTo }));
    restMock.onGet(`contracts/${longZeroFrom}`).reply(404, JSON.stringify(NOT_FOUND_RES));
    restMock.onGet(`contracts/${custodyTo}`).reply(404, JSON.stringify(NOT_FOUND_RES));

    const result = await ethImpl.getBlockByNumber(numberTo0x(BLOCK_NUMBER), true, requestDetails);
    expect(result).to.exist;
    expect(result!.transactions).to.have.lengthOf(1);
    const tx = result!.transactions[0] as Transaction;
    expect(tx.from.toLowerCase()).to.equal(trueSender);
    expect(tx.from.toLowerCase()).to.not.equal('0x9433700894fb73beb3db5f112fdb5ce93c87f4e3');
  });
});
