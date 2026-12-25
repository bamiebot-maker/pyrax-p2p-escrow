// SPDX-License-Identifier: MIT
pragma solidity >=0.8.20 <0.10.0;

/// @title PYRAX Simple P2P Escrow
/// @notice Buyer locks PYRX on deploy. Buyer can release to Seller,
///         Seller can refund Buyer, or Buyer can reclaim after timeout.
contract SimpleEscrow {
    enum State { Locked, Released, Refunded }

    address public immutable buyer;
    address public immutable seller;
    uint256 public immutable amount;
    uint256 public immutable deadline;
    State public state;

    event Released(address indexed seller, uint256 amount);
    event Refunded(address indexed buyer, uint256 amount);

    /// @param _seller Wallet address of the seller receiving funds on release.
    /// @param _timeoutSeconds Seconds until the buyer can reclaim if seller ghosts.
    constructor(address _seller, uint256 _timeoutSeconds) payable {
        require(_seller != address(0) && _seller != msg.sender, "Invalid seller");
        require(msg.value > 0, "Must lock PYRX");
        require(_timeoutSeconds > 0, "Timeout must be > 0");

        buyer = msg.sender;
        seller = _seller;
        amount = msg.value;
        deadline = block.timestamp + _timeoutSeconds;
        state = State.Locked;
    }

    /// @notice Buyer confirms delivery and sends locked PYRX to Seller.
    function release() external {
        require(msg.sender == buyer, "Only buyer");
        require(state == State.Locked, "Not locked");

        state = State.Released;
        (bool ok, ) = payable(seller).call{value: amount}("");
        require(ok, "Transfer failed");
        emit Released(seller, amount);
    }

    /// @notice Seller voluntarily refunds locked PYRX back to Buyer.
    function refund() external {
        require(msg.sender == seller, "Only seller");
        require(state == State.Locked, "Not locked");

        state = State.Refunded;
        (bool ok, ) = payable(buyer).call{value: amount}("");
        require(ok, "Transfer failed");
        emit Refunded(buyer, amount);
    }

    /// @notice Buyer reclaims PYRX if Seller fails to deliver before deadline.
    function claimTimeout() external {
        require(msg.sender == buyer, "Only buyer");
        require(state == State.Locked, "Not locked");
        require(block.timestamp >= deadline, "Deadline not reached");

        state = State.Refunded;
        (bool ok, ) = payable(buyer).call{value: amount}("");
        require(ok, "Transfer failed");
        emit Refunded(buyer, amount);
    }
}
