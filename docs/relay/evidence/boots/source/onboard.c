/* Native guest entry for the Relay Newswire fixture. The OS hosts a static ELF. */
#define _GNU_SOURCE
#include <errno.h>
#include <fcntl.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <sys/syscall.h>
#include <unistd.h>
#include "sha256.h"

static const char acr_pin[] = "649211ff2d765e06b5d5eb31dc80af6f97aedea242f2dcb5b77b3fa270ef34d6";
static const char scarlett_pin[] = "beb437aea72b8021c57e7072ab9da3a028a634145ba5c72164fc2359a0aa3558";
static char commission[1024], parent[8192];

static void emit(const char *s) {
    size_t left = strlen(s);
    while (left) {
        long count = syscall(SYS_write, 1, s, left);
        if (count <= 0) _exit(92);
        s += count;
        left -= (size_t)count;
    }
}
static void stop(const char *reason) {
    emit("RELAY REFUSED "); emit(reason); emit("\n"); _exit(2);
}
/* Stream the two source texts without depending on the VM's memory limit. */
static void inspect(const char *name, const char *pin, char *copy, size_t capacity) {
    int fd = syscall(SYS_open, name, O_RDONLY, 0);
    if (fd < 0) stop(name);
    SHA256_CTX ctx; BYTE bytes[32], buf[2048]; size_t total = 0;
    sha256_init(&ctx);
    for (;;) {
        long n = read(fd, buf, sizeof(buf));
        if (n < 0) stop("read");
        if (n == 0) break;
        if (copy) {
            if (total + (size_t)n >= capacity) stop("length");
            memcpy(copy + total, buf, n);
        }
        sha256_update(&ctx, buf, n);
        total += (size_t)n;
    }
    close(fd);
    if (!total) stop("empty file");
    if (copy) copy[total] = '\0';
    sha256_final(&ctx, bytes);
    char hash[65], line[240];
    for (size_t i=0; i<32; i++) snprintf(hash + 2*i, 3, "%02x", bytes[i]);
    snprintf(line, sizeof(line), "RELAY INPUT %s %zu %s\n", name, total, hash); emit(line);
    if (pin && strcmp(hash, pin)) stop("digest mismatch");
}

static const struct { const char *node, *parent; } tree[] = {
    {"Root","principal"},{"A","Root"},{"A1","A"},{"A2","A"},
    {"B","Root"},{"B1","B"},{"B2","B"}
};
int main(void) {
    inspect("commission.txt", NULL, commission, sizeof(commission));
    char node[16], owner[16], attempt[20], parent_hash[65], tail[2];
    int fields = sscanf(commission,
        "case=relay-newswire\nnode=%15s\nparent=%15s\nattempt=%19s\nparent_sha256=%64s\n"
        "principal=human\nautopilot=off\nmodules=Scarlett-Core\nmethod=acr.core-1.0\n"
        "authority=observe-and-report\nproduction_write=none\nend=confirmed%1s",node,owner,attempt,parent_hash,tail);
    if (fields != 4 || !strstr(commission,"\nend=confirmed\n") ||
        !strstr(commission,"\nprincipal=human\nautopilot=off\nmodules=Scarlett-Core\nmethod=acr.core-1.0\nauthority=observe-and-report\nproduction_write=none\n")) stop("commission");
    int found = 0;
    for (size_t i=0; i<sizeof(tree)/sizeof(tree[0]); i++)
        if (!strcmp(node,tree[i].node) && !strcmp(owner,tree[i].parent)) found++;
    if (found != 1) stop("tree assignment");
    inspect("acr-core.md", acr_pin, NULL, 0);
    inspect("scarlett-core.md", scarlett_pin, NULL, 0);
    inspect("parent.json", parent_hash, parent, sizeof(parent));
    char key[96];
    if (!strcmp(node,"Root")) {
        if (!strstr(parent,"\"kind\": \"fixture-commission\"")) stop("fixture commission");
    } else {
        snprintf(key, sizeof(key), "\"node\": \"%s\"",owner);
        if (!strstr(parent,key) || !strstr(parent,"\"status\": \"ready\"")) stop("parent not ready");
    }
    char result[220];
    snprintf(result,sizeof(result),"RELAY READY node=%s parent=%s attempt=%s principal=human autopilot=off scope=Scarlett-Core production_write=none\n",node,owner,attempt);
    emit(result); return 0;
}
