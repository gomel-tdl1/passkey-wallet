// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {AccountWebAuthn} from "./AccountWebAuthn.sol";
import {ERC7579Utils, Execution} from "@openzeppelin/contracts/account/utils/draft-ERC7579Utils.sol";

/// @title PasskeyWallet
/// @notice Our wallet: a passkey account from OpenZeppelin, plus our own rules.
contract PasskeyWallet is AccountWebAuthn {
    /// @notice The most ETH the wallet may send in one UTC day, unless the limit is changed.
    /// @dev Wallets are clones, so state variables must not have initial values. Their defaults
    /// come from this constant instead.
    uint256 public constant DEFAULT_DAILY_LIMIT = 0.01 ether;

    /// @notice An operation asked for more ETH than is left for the day.
    /// @param requested The ETH the whole call would send.
    /// @param remaining The ETH left today before this call.
    error DailyLimitExceeded(uint256 requested, uint256 remaining);

    /// @dev The UTC day (days since 1970-01-01) on which _spentAmount was counted.
    uint256 private _spentDay;
    /// @dev The ETH sent on day _spentDay.
    uint256 private _spentAmount;

    /// @dev Locks the shared implementation, so nobody can set its signer. Its placeholder key,
    /// set by the constructor of AccountWebAuthn (from OpenZeppelin's example), is public, so
    /// never send ETH to the implementation address. Clones have their own storage and their own
    /// key, and each one is initialized once, through AccountFactory.
    constructor() {
        _disableInitializers();
    }

    /// @notice The most ETH the wallet may send in one UTC day right now.
    function dailyLimit() public view returns (uint256) {
        return DEFAULT_DAILY_LIMIT;
    }

    /// @notice The ETH already sent today. A new UTC day starts at 00:00 UTC, when this returns 0.
    function spentToday() public view returns (uint256) {
        return _spentDay == block.timestamp / 1 days ? _spentAmount : 0;
    }

    /// @notice Runs a batch of calls, as OpenZeppelin's execute does, after checking the daily limit.
    /// @dev Only the ETH in the batch counts, added together. Network fees do not count, and a
    /// call that sends no ETH is always allowed. The total is saved before the calls run, so a
    /// nested execute call sees it. If any call fails, the whole transaction reverts, the saved
    /// total included, so a failed transfer does not count.
    function execute(bytes32 mode, bytes calldata executionData) public payable override {
        Execution[] calldata batch = ERC7579Utils.decodeBatch(executionData);
        uint256 total = 0;
        for (uint256 i = 0; i < batch.length; ++i) {
            total += batch[i].value;
        }

        if (total > 0) {
            uint256 spent = spentToday();
            uint256 limit = dailyLimit();
            // If the limit was lowered below what is already spent, nothing is left.
            uint256 remaining = spent < limit ? limit - spent : 0;
            if (total > remaining) revert DailyLimitExceeded(total, remaining);

            _spentDay = block.timestamp / 1 days;
            _spentAmount = spent + total;
        }

        super.execute(mode, executionData);
    }
}
