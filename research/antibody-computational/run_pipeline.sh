#!/usr/bin/env bash
# Re-execute on approved public inputs in a separate work directory.
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
W="$(realpath -m "${1:?usage: run_pipeline.sh private_work_dir public_output_dir}")"
OUT="$(realpath -m "${2:?public_output_dir}")"
mkdir -p "$W"/{data,results,tools} "$OUT"
cd "$W"
# Install pinned packages in env and env-antifold per README and model repositories.
# igfold needs the pinned AntiBERTy weights in its normal model cache.
PY="$W/env/bin/python"; APY="$W/env-antifold/bin/python"
test -x "$PY"; test -x "$APY"
clone_pin() { if [ ! -d "$2/.git" ]; then git clone "$1" "$2"; fi; git -C "$2" checkout "$3"; }
clone_pin https://github.com/HyrienLab/igblastr.git tools/igblastr 38138f521cf125c93bb8a8ebfaf446577f4aac81
clone_pin https://github.com/dauparas/ProteinMPNN.git tools/ProteinMPNN 8907e6671bfbfc92303b5f79c4b5e6ce47cdef57
clone_pin https://github.com/oxpig/AntiFold.git tools/AntiFold 9918344067f34a6b026f2634fdba212fc3e6e986
base=https://media.githubusercontent.com/media/OncologyHNJ/crocketa/4b92706b835e41190ecbb9f96cdcce7b4e492829/testData/sc5p_v2_hs_B_1k_multi_5gex_b_fastqs_subset/sc5p_v2_hs_B_1k_b
for n in 1 2; do test -s "data/read$n.fastq.gz" || curl -fL "$base/sc5p_v2_hs_B_1k_b_S1_L001_R${n}_001.fastq.gz" -o "data/read$n.fastq.gz"; done
for p in 3K1K 3G9A 7E53 9WPI; do test -s "data/$p.pdb" || curl -fL "https://files.rcsb.org/download/$p.pdb" -o "data/$p.pdb"; done
if [ ! -x tools/ncbi-igblast-1.22.0/bin/igblastn ]; then
 curl -fL 'https://ftp.ncbi.nlm.nih.gov/blast/executables/igblast/release/1.22.0/ncbi-igblast-1.22.0-x64-linux.tar.gz' -o tools/igblast.tar.gz
 tar -xzf tools/igblast.tar.gz -C tools
fi
export IGDATA="$W/tools/ncbi-igblast-1.22.0"
"$PY" "$HERE/prepare_inputs.py" "$W" inputs
"$PY" "$HERE/analysis.py" qc data/read1.fastq.gz data/read2.fastq.gz results/raw_qc.json
for db in data/igdb data/igdb2024; do
 for region in V D J; do "$IGDATA/bin/makeblastdb" -in "$db/germline_$region.fasta" -dbtype nucl -parse_seqids -out "$db/$region"; done
done
igblast() { local db=$1 query=$2 output=$3; "$IGDATA/bin/igblastn" -query "$query" -germline_db_V "$db/V" -germline_db_D "$db/D" -germline_db_J "$db/J" -organism human -domain_system imgt -ig_seqtype Ig -auxiliary_data "$db/human_j.aux" -outfmt 19 -num_threads 4 -out "$output"; }
igblast data/igdb data/healthy_pairs.fasta results/healthy_pairs.airr.tsv
igblast data/igdb2024 data/reference_500pairs.fasta results/reference_2024.airr.tsv
"$PY" "$HERE/analysis.py" airr results/healthy_pairs.airr.tsv results/airr_metrics.json
"$PY" "$HERE/prepare_inputs.py" "$W" aa
"$W/env/bin/anarcii" data/anarcii_1000.fasta --cpu --ncpu 4 --mode speed --output results/anarcii_1000.csv
"$W/env/bin/anarcii" data/gfp_vhh_structures.fasta --cpu --ncpu 4 --seq_type vhh --mode accuracy --output results/gfp_vhh_numbering.csv
mkdir -p tools/AntiFold/models
test -s tools/AntiFold/models/model.pt || curl -fL https://github.com/oxpig/AntiFold/releases/download/weights-v1/model.pt -o tools/AntiFold/models/model.pt
echo 'd5c442fa0372c28f4d0026d2f551b6f8ba7e7a127cb6837813a88093ed233e9e  tools/AntiFold/models/model.pt' | sha256sum -c -
# Only worker configuration, not model code; needed for single-process environments.
sed -i 's/num_workers = min(num_threads, 4)/num_workers = 0/' tools/AntiFold/antifold/antiscripts.py
for item in '3K1K C' '3G9A B' '7E53 B' '9WPI B'; do
 set -- $item; p=$1;c=$2
 "$PY" tools/ProteinMPNN/protein_mpnn_run.py --pdb_path "results/backbones/${p}_native.pdb" --out_folder "results/mpnn/$p" --num_seq_per_target 8 --sampling_temp '0.1 0.3' --batch_size 4 --seed 42 --save_score 1
 "$W/env/bin/igfold" fold --fasta "results/igfold/$p.fasta" --output "results/igfold/$p.pdb" --truncate --num-models 4 --device cpu --refine none
 PYTHONPATH="$W/tools/AntiFold" "$APY" tools/AntiFold/antifold/main.py --pdb_file "results/backbones/${p}_native.pdb" --nanobody_chain "$c" --out_dir "results/antifold/$p" --model_path tools/AntiFold/models/model.pt --num_seq_per_target 0 --num_threads 2 --seed 42
done
"$PY" "$HERE/report.py" "$W" "$OUT"
"$PY" "$HERE/cover.py" "$OUT"
