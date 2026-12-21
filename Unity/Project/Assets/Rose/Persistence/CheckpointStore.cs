using System;
using System.IO;
using System.Security.Cryptography;
using Rose.Simulation;

namespace Rose.Persistence
{
    public static class CheckpointStore
    {
        static byte[] Encode(Checkpoint state)
        {
            using var stream = new MemoryStream();
            using var writer = new BinaryWriter(stream);
            writer.Write("Rose");
            writer.Write(Checkpoint.Format);
            writer.Write(Checkpoint.Rules);
            writer.Write(state.Tick);
            writer.Write(state.Sequence);
            writer.Write(state.Delivered);
            writer.Write(state.WorldStream);
            writer.Write(state.WeatherStream);
            using var hash = SHA256.Create();
            writer.Write(hash.ComputeHash(stream.ToArray()));
            return stream.ToArray();
        }

        public static Checkpoint Read(string path)
        {
            var size = new FileInfo(path).Length;
            if (size < 32 || size > 256) throw new InvalidDataException("Invalid size");
            var bytes = File.ReadAllBytes(path);
            using var hash = SHA256.Create();
            var digest = hash.ComputeHash(bytes, 0, bytes.Length - 32);
            for (int i = 0; i < digest.Length; ++i)
                if (digest[i] != bytes[bytes.Length - 32 + i])
                    throw new InvalidDataException("Damaged checkpoint");
            using var reader = new BinaryReader(new MemoryStream(bytes, 0, bytes.Length - 32));
            if (reader.ReadString() != "Rose" || reader.ReadInt32() != Checkpoint.Format ||
                reader.ReadString() != Checkpoint.Rules)
                throw new InvalidDataException("Incompatible checkpoint");
            var result = new Checkpoint(reader.ReadInt64(), reader.ReadInt64(), reader.ReadInt64(),
                reader.ReadUInt32(), reader.ReadUInt32());
            if (reader.BaseStream.Position != reader.BaseStream.Length)
                throw new InvalidDataException("Unexpected payload");
            return result;
        }

        // Single writer per slot. Never rotate an invalid primary over the backup.
        public static void Save(string path, Checkpoint state)
        {
            var temp = path + "." + Guid.NewGuid().ToString("N") + ".tmp";
            try
            {
                File.WriteAllBytes(temp, Encode(state));
                Read(temp);
                if (File.Exists(path))
                {
                    Read(path);
                    File.Replace(temp, path, path + ".bak");
                }
                else File.Move(temp, path);
            }
            finally { if (File.Exists(temp)) File.Delete(temp); }
        }
    }
}
