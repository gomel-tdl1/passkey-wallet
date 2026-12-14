// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {AccountWebAuthn} from "./AccountWebAuthn.sol";

/// @title PasskeyWallet
/// @notice Our wallet: a passkey account from OpenZeppelin, plus our own rules.
contract PasskeyWallet is AccountWebAuthn {
    /// @dev Locks the shared implementation, so nobody can set its signer. Its placeholder key,
    /// set by the constructor of AccountWebAuthn (from OpenZeppelin's example), is public, so
    /// never send ETH to the implementation address. Clones have their own storage and their own
    /// key, and each one is initialized once, through AccountFactory.
    constructor() {
        _disableInitializers();
    }
}
