/*
 * The Bluetooth side: one service with a Command characteristic the app writes
 * to, and Status and Data characteristics the sensor notifies on. The byte
 * layouts are in protocol.h. This module only moves bytes; the sketch decides
 * what to do with a command and what to send back.
 */
#pragma once
#include <Arduino.h>

// Set up advertising and the service. `name` is like "SB-01".
void bleBegin(const char* name);

bool bleConnected();

// Largest notification payload the current connection allows (MTU - 3). Used to
// work out how many samples fit in one Data packet. Falls back to 20 before a
// connection sets a bigger MTU.
uint16_t bleMaxPayload();

// Notify helpers. Status is small; Data is one capture packet. Both return false
// when the Bluetooth buffer is momentarily full, so the caller can retry.
bool bleNotifyStatus(const uint8_t* data, uint16_t len);
bool bleNotifyData(const uint8_t* data, uint16_t len);

// A command arrived from the app: copies it out and clears the pending flag.
// Returns the length, or 0 if nothing is waiting.
uint16_t blePollCommand(uint8_t* out, uint16_t maxLen);
