"""Run the built Windows app against an ephemeral, non-executing SSH echo server."""
import base64
import ctypes
import msvcrt
import os
import struct
import pathlib
import socket
import subprocess
import sys
import tempfile
import threading
import time

import paramiko
from cryptography.hazmat.primitives import serialization
from cryptography.hazmat.primitives.asymmetric.ed25519 import Ed25519PrivateKey


class Files(paramiko.SFTPServerInterface):
    def __init__(self, server, folder):
        super().__init__(server)
        self.file = pathlib.Path(folder,"test.txt")
    def stat(self,path):
        if path not in ("/resume.bin","/resume.bin.dendrihop.part"):
            return paramiko.SFTP_NO_SUCH_FILE
        p=self.file.parent/path[1:]
        if not p.exists():
            return paramiko.SFTP_NO_SUCH_FILE
        attrs=paramiko.SFTPAttributes.from_stat(p.stat())
        attrs.st_mtime=1700000000
        return attrs
    lstat=stat
    def open(self,path,flags,attr):
        if path in ("/resume.bin","/resume.bin.dendrihop.part"):
            owner=self
            class Handle(paramiko.SFTPHandle):
                def stat(self):
                    return owner.stat(path)
                def write(self,offset,data):
                    assert offset>=131072
                    return super().write(offset,data)
                def read(self,offset,length):
                    return super().read(offset,length)
            h=Handle(flags)
            h.readfile=(self.file.parent/path[1:]).open("r+b")
            h.writefile=h.readfile
            return h
        if path=="/slow.bin":
            class Slow(paramiko.SFTPHandle):
                def write(self,offset,data):
                    if offset:
                        time.sleep(.5)
                    return paramiko.SFTP_OK
                def read(self,offset,length):
                    if offset:
                        time.sleep(.5)
                        return b""
                    return b"x"*min(length,32768)
            return Slow(flags)
        assert path == "/test.txt"
        h = paramiko.SFTPHandle(flags)
        if flags & os.O_WRONLY:
            h.writefile = self.file.open("xb")
        else:
            h.readfile = self.file.open("rb")
        return h
    def canonicalize(self,path):
        return "/" if path in ("/",".") else path
    def list_folder(self,path):
        assert path == "/"
        return [paramiko.SFTPAttributes.from_stat(p.stat(),p.name) for p in (self.file,self.file.parent/"sample",self.file.parent/"renamed") if p.exists()]
    def mkdir(self,path,attr):
        assert path=="/sample"
        (self.file.parent/"sample").mkdir()
        return paramiko.SFTP_OK
    def rename(self,src,dest):
        if (src,dest)==("/resume.bin.dendrihop.part","/resume.bin"):
            p=self.file.parent/src[1:]
            assert p.read_bytes()==bytes(i%251 for i in range(262144))
            p.rename(self.file.parent/dest[1:])
            print("Verified resumed upload bytes",flush=True)
            return paramiko.SFTP_OK
        assert (src,dest)==("/sample","/renamed")
        (self.file.parent/"sample").rename(self.file.parent/"renamed")
        return paramiko.SFTP_OK
    def rmdir(self,path):
        assert path=="/renamed"
        (self.file.parent/"renamed").rmdir()
        return paramiko.SFTP_OK
    def remove(self,path):
        assert path=="/test.txt"
        self.file.unlink()
        return paramiko.SFTP_OK

def echo(channel):
    channel.settimeout(4)
    assert channel.recv(4)==b"ping"
    channel.sendall(b"pong")

class Server(paramiko.ServerInterface):
    def __init__(self, public_key):
        self.public_key = public_key
        self.auth = []
        self.ready = threading.Event()
        self.sized = threading.Event()
        self.term = None
        self.direct = set()
        self.remote = None
        self.data = None

    def cancel_port_forward_request(self,address,port):
        print("Remote stopped",flush=True)

    def check_port_forward_request(self,address,port):
        assert address=="127.0.0.1"
        self.remote = (address,port)
        return port

    def check_channel_exec_request(self,ch,command):
        if command.startswith(b"# dendrihop-linux") or command==b"hostname":
            def sample():
                time.sleep(.04)
                ch.sendall(b"fixture" if command==b"hostname" else b"host=fixture\ncpu=23\n")
                ch.send_exit_status(0)
                ch.close()
            threading.Thread(target=sample,daemon=True).start()
            return True
        if command==b"scp -t '/slow.bin'":
            def slow_upload():
                time.sleep(.04)
                ch.settimeout(4)
                ch.sendall(b"\0")
                header=ch.makefile("rb").readline()
                assert header==b"C0600 8388608 slow.bin\n"
                ch.sendall(b"\0")
            threading.Thread(target=slow_upload,daemon=True).start()
            return True
        if command==b"scp -f '/slow.bin'":
            def slow():
                time.sleep(.04)
                ch.settimeout(4)
                assert ch.recv(1)==b"\0"
                ch.sendall(b"C0600 99999 slow.bin\n")
                assert ch.recv(1)==b"\0"
                ch.sendall(b"x"*16384)
            threading.Thread(target=slow,daemon=True).start()
            return True
        if command not in (b"scp -t '/test.txt'",b"scp -f '/test.txt'"):
            return False
        def respond():
            time.sleep(.04)
            ch.settimeout(5)
            reader=ch.makefile("rb")
            if b" -t " in command:
                ch.sendall(b"\0")
                assert reader.readline()==b"C0600 13 test.txt\n"
                ch.sendall(b"\0")
                self.data=reader.read(13)
                assert reader.read(1)==b"\0"
                ch.sendall(b"\0")
            else:
                assert reader.read(1)==b"\0"
                ch.sendall(b"C0600 13 test.txt\n")
                assert reader.read(1)==b"\0"
                ch.sendall(self.data+b"\0")
            reader.close()
        threading.Thread(target=respond,daemon=True).start()
        return True

    def get_allowed_auths(self, username):
        return "publickey,password,keyboard-interactive"

    def check_auth_interactive(self, username, submethods):
        self.auth.append("interactive")
        return paramiko.InteractiveQuery("Fixture", "", ("Fixture code", False))

    def check_auth_interactive_response(self, responses):
        return paramiko.AUTH_SUCCESSFUL if responses == ["test-code"] else paramiko.AUTH_FAILED

    def check_channel_direct_tcpip_request(self, chanid, origin, destination):
        if destination[0] == "fixture.invalid":
            self.direct.add(chanid)
            return paramiko.OPEN_SUCCEEDED
        return paramiko.OPEN_FAILED_ADMINISTRATIVELY_PROHIBITED

    def check_auth_password(self, username, password):
        self.auth.append("password")
        if username == "fixture" and password == "fixture-only":
            return paramiko.AUTH_SUCCESSFUL
        return paramiko.AUTH_FAILED

    def check_auth_publickey(self, username, key):
        self.auth.append("key")
        if username == "fixture" and key.asbytes() == self.public_key:
            return paramiko.AUTH_SUCCESSFUL
        return paramiko.AUTH_FAILED

    def check_channel_request(self, kind, chanid):
        return paramiko.OPEN_SUCCEEDED if kind == "session" else paramiko.OPEN_FAILED_ADMINISTRATIVELY_PROHIBITED

    def check_channel_pty_request(self, channel, term, width, height, *args):
        self.term = term
        return True

    def check_channel_window_change_request(self, channel, width, height, *args):
        if width > 1 and height > 0:
            self.sized.set()
        return True

    def check_channel_shell_request(self, channel):
        self.ready.set()
        return True


def agent_fixture(pid, key, public, signed):
    # Private test-only pipe. This fixture signs one SSH authentication request.
    kernel = ctypes.WinDLL("kernel32", use_last_error=True)
    create = kernel.CreateNamedPipeW
    create.restype = ctypes.c_void_p
    handle = create(r"\\.\pipe\dendrihop-test-" + str(pid), 0x80003, 8, 1, 8192, 8192, 0, None)
    if handle == ctypes.c_void_p(-1).value:
        raise ctypes.WinError(ctypes.get_last_error())
    if not kernel.ConnectNamedPipe(ctypes.c_void_p(handle), None) and ctypes.get_last_error() != 535:
        raise ctypes.WinError(ctypes.get_last_error())
    def string(data):
        return struct.pack(">I", len(data)) + data
    with os.fdopen(msvcrt.open_osfhandle(handle, os.O_BINARY | os.O_RDWR), "r+b", buffering=0) as pipe:
        def read_string():
            length = struct.unpack(">I", pipe.read(4))[0]
            assert length <= 8192
            return pipe.read(length)
        assert read_string() == bytes([11])
        pipe.write(string(bytes([12,0,0,0,1]) + string(public) + string(b"fixture")))
        msg = paramiko.Message(read_string())
        assert msg.get_byte() == bytes([13])
        assert msg.get_string() == public
        data = msg.get_string()
        assert b"ssh-userauth" in data or b"ssh-connection" in data
        signature = string(b"ssh-ed25519") + string(key.sign(data))
        pipe.write(string(bytes([14]) + string(signature)))
        signed.set()
        time.sleep(.2)


class FixtureDirectory(tempfile.TemporaryDirectory):
    def cleanup(self):
        # Windows can retain the process working directory briefly after exit.
        for attempt in range(31):
            try:
                return super().cleanup()
            except PermissionError as error:
                if error.winerror != 32 or attempt == 30:
                    raise
                time.sleep(.1)


def run(executable):
    host = paramiko.RSAKey.generate(2048)
    replacement = paramiko.RSAKey.generate(2048)
    identity = Ed25519PrivateKey.generate()
    public = identity.public_key().public_bytes(serialization.Encoding.OpenSSH, serialization.PublicFormat.OpenSSH)
    with FixtureDirectory() as folder, socket.socket() as sock:
        pathlib.Path(folder, "fixture_ed25519").write_bytes(identity.private_bytes(
            serialization.Encoding.PEM, serialization.PrivateFormat.OpenSSH,
            serialization.BestAvailableEncryption(b"test-passphrase")))
        pathlib.Path(folder,"resume.bin.dendrihop.part").write_bytes(bytes(i%251 for i in range(131072)))
        sock.bind(("127.0.0.1", 0))
        sock.listen(5)
        sock.settimeout(1)
        process = subprocess.Popen([str(executable), "--smoke-test", str(sock.getsockname()[1])], cwd=folder)
        signed = threading.Event()
        threading.Thread(target=agent_fixture,args=(process.pid,identity,base64.b64decode(public.split()[1]),signed),daemon=True).start()
        deadline = time.monotonic() + 65
        try:
            for index in range(1, 11):
                while True:
                    if process.poll() is not None or time.monotonic() > deadline:
                        raise AssertionError(f"App stopped before connection {index}, status {process.poll()}")
                    try:
                        connection, _ = sock.accept()
                        break
                    except TimeoutError:
                        continue
                server = Server(base64.b64decode(public.split()[1]))
                if index == 6:
                    header = b""
                    while not header.endswith(b"\r\n\r\n"):
                        byte = connection.recv(1)
                        assert byte and len(header)<4096
                        header += byte
                    assert header.startswith(b"CONNECT 127.0.0.1:")
                    connection.sendall(b"HTTP/1.1 200 OK\r\n\r\n")
                if index == 7:
                    reader = connection.makefile("rb", buffering=0)
                    assert reader.read(3) == bytes([5,1,0])
                    connection.sendall(bytes([5,0]))
                    assert reader.read(10) == bytes([5,1,0,1,127,0,0,1])+sock.getsockname()[1].to_bytes(2,"big")
                    connection.sendall(bytes([5,0,0,1,127,0,0,1,0,0]))
                    reader.close()
                with paramiko.Transport(connection) as transport:
                    transport.add_server_key(replacement if index == 3 else host)
                    transport.use_compression(True)
                    if index==2:
                        transport.set_subsystem_handler("sftp",paramiko.SFTPServer,Files,folder)
                    try:
                        transport.start_server(server=server)
                        channel = transport.accept(10)
                        if index == 9:
                            assert channel
                            target = Server(server.public_key)
                            with paramiko.Transport(channel) as inner:
                                inner.add_server_key(host)
                                inner.start_server(server=target)
                                shell = inner.accept(10)
                                assert shell and target.ready.wait(5)
                                assert target.auth == ["password"]
                                inner.join(timeout=3)
                                assert not inner.is_active()
                            transport.join(timeout=3)
                            assert not transport.is_active()
                        if index in (2, 5, 6, 7, 8, 10):
                            assert channel and server.ready.wait(5)
                            assert server.term == b"vt100"
                            assert transport.remote_cipher == "aes256-ctr"
                            if index != 2:
                                while transport.is_active() and time.monotonic() < deadline:
                                    time.sleep(.025)
                            if index == 2:
                                channel.settimeout(8)
                                assert channel.recv(100) == b"fixture-check\r"
                                assert server.sized.wait(3)
                                channel.sendall(b"fixture-response\r\n")
                                channels=[]
                                echoes=0
                                while transport.is_active() and time.monotonic() < deadline:
                                    ch=transport.accept(.03)
                                    if ch:
                                        channels.append(ch)
                                        if ch.chanid in server.direct:
                                            echo(ch)
                                            echoes+=1
                                    if server.remote:
                                        dest,server.remote=server.remote,None
                                        ch=transport.open_forwarded_tcpip_channel(("127.0.0.1",12345),dest)
                                        channels.append(ch)
                                        echo(ch)
                                        echoes+=1
                                assert echoes==3 and server.data==b"fixture\0bytes"
                                print("SFTP and SCP round trips, upload and download cancellation, three tunnels passed")
                    except (EOFError, ConnectionError, paramiko.SSHException):
                        if index not in (1, 3, 4):
                            raise
                print("Handshake", index, "authentication methods", server.auth, flush=True)
                if index in (1, 3):
                    assert not server.auth
                elif index == 8:
                    assert server.auth == ["interactive"]
                elif index in (2, 4, 6, 7):
                    assert server.auth == ["password"]
                else:
                    assert "key" in server.auth
            assert signed.is_set()
            sock.settimeout(5)
            for protocol in ("Raw TCP","Telnet","GNS3"):
                with sock.accept()[0] as client:
                    client.settimeout(4)
                    reader=client.makefile("rb")
                    assert reader.read(6)==b"ping\r\n"
                    if protocol!="Raw TCP":
                        client.sendall(b"\xff\xfb\x01")
                        assert reader.read(3)==b"\xff\xfd\x01"
                    client.sendall(b"pong")
                    reader.close()
                print(protocol,"passed")
            assert process.wait(timeout=15) == 0
            print("SSH executable integration passed")
        finally:
            if process.poll() is None:
                process.kill()
                process.wait()


if __name__ == "__main__":
    run(pathlib.Path(sys.argv[1]).resolve())
