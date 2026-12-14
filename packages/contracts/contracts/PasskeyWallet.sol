// SPDX-License-Identifier: MIT
pragma solidity ^0.8.27;

import {AccountWebAuthn} from "./AccountWebAuthn.sol";

/// @title PasskeyWallet
/// @notice Our wallet: a passkey account from OpenZeppelin, plus our own rules.
contract PasskeyWallet is AccountWebAuthn {
    /// @dev The shared implementation must never get an owner. Every clone runs this code, so
    /// if anyone could initialize the implementation itself, they could take control of its
    /// logic. Disabling initializers here locks the implementation. Clones get their own storage
    /// and are still initialized once, through AccountFactory.
    constructor() {
        _disableInitializers();
    }
}
